/* Optional Bilibili Toy JS SDK adapter. Pure UI/storage/leaderboard bridge; never alters simulation. */
window.ToyBridge=(()=>{
  const STORAGE_KEY='evz_profile_v1';
  const BOARD_RANK=1,BOARD_KILLS=2;
  const RATE_LIMIT_CODE=307044;
  const MAX_VALUE_BYTES=960;
  const MIN_SCORE=-16777216,MAX_SCORE=16777215;

  let initialized=false,cloudEnabled=false,shareSupported=false;
  let offContainer=null,offPageClose=null;
  let cachedBoard=null,bestSubmittedKills=0;

  const isToyEnv=()=>Boolean(window.TOY_MODE||(typeof window.toy==='object'&&window.toy!==null));
  const available=()=>typeof window.toy==='object'&&window.toy!==null;
  const isRateLimited=err=>Boolean(err&&err.type==='http_error'&&Number(err.code)===RATE_LIMIT_CODE);
  const clampScore=v=>Math.max(MIN_SCORE,Math.min(MAX_SCORE,Math.round(Number(v)||0)));
  const utf8Length=str=>{try{return new TextEncoder().encode(str).length;}catch{return str.length*3;}};

  function wait(ms){return new Promise(resolve=>setTimeout(resolve,ms));}

  async function withBackoff(task,attempt=0){
    try{
      return await task();
    }catch(err){
      if(isRateLimited(err)&&attempt<2){
        await wait(1500*Math.pow(2,attempt));
        return withBackoff(task,attempt+1);
      }
      if(isRateLimited(err)){
        const wrapped=new Error('请求过于频繁，请稍后再试');
        wrapped.type='http_error';
        wrapped.code=RATE_LIMIT_CODE;
        throw wrapped;
      }
      throw err;
    }
  }

  async function safeSupport(ability){
    if(!available()||typeof window.toy.isSupport!=='function')return false;
    try{return Boolean(await window.toy.isSupport(ability));}catch{return false;}
  }

  function applySafeArea(state){
    const sa=state&&state.safeArea;
    const root=document.getElementById('app');
    if(!sa||!root)return;
    const top=Math.max(0,Math.round(Number(sa.top)||0));
    const right=Math.max(0,Math.round(Number(sa.right)||0));
    const bottom=Math.max(0,Math.round(Number(sa.bottom)||0));
    const left=Math.max(0,Math.round(Number(sa.left)||0));
    root.style.paddingTop=top?top+'px':'';
    root.style.paddingRight=right?right+'px':'';
    root.style.paddingBottom=bottom?bottom+'px':'';
    root.style.paddingLeft=left?left+'px':'';
  }

  function encodeProfile(profile){
    const score=Math.max(0,Math.round(Number(profile?.score)||0));
    const peakKills=Math.max(bestSubmittedKills,Math.round(Number(profile?.bestKills)||0));
    const list=Array.isArray(profile?.history)?profile.history.slice(0,12):[];
    const compact=list.map(r=>[
      r.win?1:0,
      String(r.civId||'hk_police').slice(0,18),
      String(r.mode||'1v1').slice(0,6),
      r.ranked?1:0,
      Math.max(0,Math.round(Number(r.time)||0)),
      Math.max(0,Math.round(Number(r.kills)||0)),
      String(r.at||'').slice(0,16)
    ]);
    let payload=JSON.stringify({v:1,s:score,k:peakKills,h:compact});
    while(compact.length>0&&utf8Length(payload)>MAX_VALUE_BYTES){
      compact.pop();
      payload=JSON.stringify({v:1,s:score,k:peakKills,h:compact});
    }
    return payload;
  }

  function decodeProfile(raw){
    if(typeof raw!=='string'||!raw)return null;
    try{
      const data=JSON.parse(raw);
      if(!data||typeof data!=='object')return null;
      const score=Math.max(0,Math.round(Number(data.s)||0));
      const bestKills=Math.max(0,Math.round(Number(data.k)||0));
      const history=Array.isArray(data.h)?data.h.filter(Array.isArray).map((row,idx)=>({
        id:'cloud-'+idx+'-'+(row[6]||''),
        win:Boolean(row[0]),
        civId:String(row[1]||'hk_police'),
        mode:String(row[2]||'1v1'),
        ranked:Boolean(row[3]),
        time:Math.max(0,Number(row[4])||0),
        kills:Math.max(0,Number(row[5])||0),
        at:String(row[6]||new Date().toISOString().slice(0,16))
      })):[];
      return {score,bestKills,history};
    }catch{
      return null;
    }
  }

  async function init(){
    if(initialized)return {cloud:cloudEnabled,share:shareSupported};
    initialized=true;
    if(!available())return {cloud:false,share:false};

    // 1) Safe area adaptation (Bilibili App only)
    if(await safeSupport('getContainerState')){
      try{applySafeArea(await window.toy.getContainerState());}catch{}
    }
    if(await safeSupport('onContainerChange')&&typeof window.toy.onContainerChange==='function'){
      try{offContainer=window.toy.onContainerChange(applySafeArea);}catch{}
    }
    if(await safeSupport('onPageClose')&&typeof window.toy.onPageClose==='function'){
      try{offPageClose=window.toy.onPageClose(()=>cleanup());}catch{}
    }

    // 2) Feature probes (one-shot at startup)
    shareSupported=await safeSupport('share');
    const canRead=await safeSupport('getCloudStorage');
    const canWrite=await safeSupport('setCloudStorage');
    cloudEnabled=canRead&&canWrite;

    let remoteProfile=null;
    if(cloudEnabled){
      try{
        const data=await withBackoff(()=>window.toy.getCloudStorage([STORAGE_KEY]));
        remoteProfile=decodeProfile(data&&data[STORAGE_KEY]);
        if(remoteProfile)bestSubmittedKills=Math.max(bestSubmittedKills,remoteProfile.bestKills||0);
      }catch(err){
        // Guest or unavailable session falls back cleanly to local storage.
        if(err&&(err.type==='not_logged_in'||err.type==='unsupported'||err.type==='user_denied')){
          cloudEnabled=false;
        }
      }
    }
    return {cloud:cloudEnabled,share:shareSupported,profile:remoteProfile};
  }

  async function saveCloudProfile(profile){
    if(!available()||!cloudEnabled)return {local:true};
    const encoded=encodeProfile(profile);
    try{
      await withBackoff(()=>window.toy.setCloudStorage({[STORAGE_KEY]:encoded}));
      return {local:false};
    }catch(err){
      if(err&&(err.type==='not_logged_in'||err.type==='unsupported')){
        cloudEnabled=false;
        return {local:true,reason:'未登录B站账号，已保存到本机'};
      }
      throw err;
    }
  }

  async function submitScores({ranked,score,kills}){
    if(!available())return {submitted:false};
    const canSubmit=await safeSupport('submitScore');
    if(!canSubmit)return {submitted:false};
    let submitted=false;
    if(ranked){
      try{
        await withBackoff(()=>window.toy.submitScore({board:BOARD_RANK,score:clampScore(score)}));
        submitted=true;
        cachedBoard=null;
      }catch(err){
        if(isRateLimited(err))throw err;
        if(err&&(err.type==='not_logged_in'||err.type==='user_denied'||err.type==='unsupported')){
          return {submitted:false,reason:err.type};
        }
        throw err;
      }
    }
    const cleanKills=clampScore(kills);
    if(cleanKills>0&&cleanKills>bestSubmittedKills){
      try{
        await withBackoff(()=>window.toy.submitScore({board:BOARD_KILLS,score:cleanKills}));
        bestSubmittedKills=cleanKills;
      }catch(err){
        if(isRateLimited(err))throw err;
      }
    }
    return {submitted};
  }

  async function getBoard(forceRefresh=false){
    if(!available())return null;
    if(cachedBoard&&!forceRefresh)return cachedBoard;
    const canList=await safeSupport('getRankList');
    if(!canList)return null;

    let list=[],total=null;
    const canInfo=await safeSupport('getRankInfo');
    if(canInfo&&typeof window.toy.getRankInfo==='function'){
      try{
        const info=await withBackoff(()=>window.toy.getRankInfo({board:BOARD_RANK,period:'all',limit:30}));
        list=Array.isArray(info?.list)?info.list:[];
        total=Number.isFinite(Number(info?.total))?Number(info.total):null;
      }catch(err){
        if(err&&err.type==='unsupported'){
          list=await withBackoff(()=>window.toy.getRankList({board:BOARD_RANK,period:'all',limit:30}));
        }else{
          throw err;
        }
      }
    }else{
      list=await withBackoff(()=>window.toy.getRankList({board:BOARD_RANK,period:'all',limit:30}));
    }

    let mine=null;
    if(await safeSupport('getMyRank')){
      try{
        const res=await withBackoff(()=>window.toy.getMyRank({board:BOARD_RANK,period:'all'}));
        if(res&&res.ranked===true)mine={rank:res.rank,score:res.score};
      }catch{}
    }

    cachedBoard={
      top:(Array.isArray(list)?list:[]).map((item,i)=>({
        rank:Number(item.rank)||i+1,
        nickname:item.nickname||'指挥官',
        avatar:item.avatar||'',
        score:Number(item.score)||0
      })),
      total,
      mine
    };
    return cachedBoard;
  }

  async function shareHome(){
    if(!available()||!shareSupported)throw new Error('仅支持在哔哩哔哩 App 内拉起分享');
    await window.toy.share({path:'index.html'});
  }

  function cleanup(){
    try{offContainer&&offContainer();}catch{}
    try{offPageClose&&offPageClose();}catch{}
    offContainer=null;
    offPageClose=null;
  }

  window.addEventListener('pagehide',cleanup);

  return {
    isToyEnv,
    available,
    cloudReady:()=>cloudEnabled,
    canShare:()=>shareSupported,
    init,
    saveCloudProfile,
    submitScores,
    getBoard,
    shareHome,
    cleanup,
    invalidateBoard:()=>{cachedBoard=null;}
  };
})();
