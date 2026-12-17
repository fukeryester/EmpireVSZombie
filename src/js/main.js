/* UI, command routing and the fixed-tick game loop. No author credentials in the client. */
(()=>{
  const $=id=>document.getElementById(id),escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const numerals=['','I','II','III','IV'];
  const app={screen:'menu',size:1,ranked:false,side:'hk',civ:'hk_police',enemy:'zom_classic',state:null,replay:false,replayPlayer:null,replaySeeking:false,seat:0,tab:'army',placing:null,sceneMenu:null,menuStack:[],network:null,local:true,paused:false,speed:1,last:0,acc:0,ended:false,lastConfig:null,aborted:false};
  let toastTimer,hudLast=0,noticeUntil=0,heroLast=0;
  const tone=type=>Sound.ui(type);
  function toast(message){$('toast').textContent=message;$('toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),3500);}
  function screen(id){app.screen=id;document.body.classList.toggle('in-battle',id==='play');if(id!=='play'){app.sceneMenu=null;app.menuStack=[];}document.querySelectorAll('.screen').forEach(s=>s.classList.toggle('active',s.id===id));document.querySelectorAll('.nav').forEach(b=>b.classList.toggle('active',b.id==='nav-'+(id==='menu'||id==='lobby'?'play':id)));$('home-link').style.pointerEvents=id==='play'?'none':'';document.querySelectorAll('.nav').forEach(b=>b.disabled=id==='play'||(id==='lobby'&&b.id!=='nav-play'));window.scrollTo(0,0);}
  const options=(ids,selected)=>ids.map(id=>`<option value="${id}" ${id===selected?'selected':''}>${escape(CIVS[id].name)}</option>`).join('');
  const resource=(type,value)=>`<i class="res ${type}"></i>${Math.round(value)}`;
  const costHTML=cost=>Object.entries(cost).map(([k,v])=>resource(k,v)).join(' ');
  const getMe=()=>app.state?.players[app.seat];
  function setup(){
    $('civ-grid').innerHTML=(app.side==='hk'?HK_CIVS:ZOM_CIVS).map(id=>`<button class="civ-card ${id===app.civ?'selected':''}" data-civ="${id}" title="${escape(CIVS[id].desc)}"><canvas data-portrait="${id}"></canvas><strong>${escape(CIVS[id].name)}</strong></button>`).join('');
    $('civ-detail').innerHTML=`<b>${escape(CIVS[app.civ].name)}</b><p>${escape(CIVS[app.civ].desc)}</p>`;
    $('enemy-civ').innerHTML=options(app.side==='hk'?ZOM_CIVS:HK_CIVS,app.enemy);
    $('sides').querySelectorAll('button').forEach(b=>b.classList.toggle('selected',b.dataset.side===app.side));
    portraits($('civ-grid'));
  }
  function portraits(root){root.querySelectorAll('canvas[data-portrait]').forEach(canvas=>{const id=canvas.dataset.portrait;Pixel.portrait(canvas,id,canvas.dataset.unit||Object.keys(CIVS[id].units)[0]);});}
  function dispatch(action){if(app.replay){toast('回放模式只读，不会提交作战指令');return {ok:false};}tone();if(!app.state||app.state.over)return {ok:false};const a={...action,seat:app.seat};if(app.local){const r=Sim.applyAction(app.state,a);if(!r.ok)toast(r.err);return r;}const requestId=app.network.action(a);return {ok:true,pending:true,requestId};}
  function localConfig(){const players=[];for(const team of ['hk','zom'])for(let i=0;i<app.size;i++){const me=team===app.side&&i===0;const ids=team==='hk'?HK_CIVS:ZOM_CIVS;const id=me?app.civ:team!==app.side&&i===0?app.enemy:ids[(i+app.size)%ids.length];players.push({team,civId:id,row:i,isAI:!me,name:me?'指挥官 · 你':'AI · '+CIVS[id].name});}return {seed:crypto.getRandomValues(new Uint32Array(1))[0],mode:`${app.size}v${app.size}`,ranked:app.ranked,players};}
  function stopRecording(reason){if(!app.state||app.replay)return null;try{const file=Replay.finish(app.state,reason);if(!file)return app.lastReplay;app.lastReplay=file;app.replaySavePromise=ReplayStore.save(file).catch(error=>({cloud:false,error:error.message}));return file;}catch(error){toast('回放未保存：'+error.message);return null;}}
  function start(config,seat,local,options={}){if(app.state&&!app.replay&&!app.ended)stopRecording('restart');app.replay=!!options.replay;app.replayPlayer=null;app.replaySeeking=false;app.lastReplay=options.record||null;app.replaySavePromise=null;app.lastConfig=config;app.local=local;app.state=Sim.createInitialState(config);app.seat=seat;app.paused=false;app.speed=1;app.acc=0;app.last=performance.now();app.ended=false;app.aborted=false;app.lastSkillEvent=null;app.pendingBuild=null;app.pendingBeast=null;app.pendingGM=null;app.gmPAt=0;app.repairSeat=seat;app.sceneMenu=null;app.menuStack=[];$('war-dialog').close();app.placing=null;app.armyLane=app.workerLane='auto';if(!app.replay){Progress.start();Replay.begin(app.state,config,seat,/^\/g\/[^/]+\/v\/([^/]+)\//.exec(location.pathname)?.[1]||null);}$('replay-toolbar').hidden=!app.replay;$('speed').hidden=app.replay;$('resign').textContent=app.replay?'退出回放':'撤退';$('combat-units').removeAttribute('data-civ');$('result-dialog').close();screen('play');const p=getMe();$('battle-civ').textContent=CIVS[p.civId].name;Pixel.portrait($('hud-civ-portrait'),p.civId,Object.keys(CIVS[p.civId].units)[0]);$('pause').disabled=!local;$('speed').disabled=!local;$('pause').textContent='Ⅱ';$('speed').textContent='1×';$('pause-label').hidden=true;$('placing-label').hidden=true;$('battle-notice').textContent='';noticeUntil=0;hud(true);requestAnimationFrame(()=>{if(app.screen==='play'&&app.state)syncSceneOverlay(getMe(),app.state);});tone();}
  function startLocal(){if(app.network){app.network.close();app.network=null;}const config=localConfig();start(config,app.side==='hk'?0:app.size,true);}
  const connectionLabel=()=>Progress.online()?(Progress.platformName()+' 已连接'):(window.ToyBridge?.isToyEnv()?'B站 Toy 就绪':'本地就绪');
  function leaveBattle(){stopRecording('left');app.replay=false;app.replayPlayer=null;app.replaySeeking=false;app.sceneMenu=null;app.menuStack=[];$('replay-toolbar').hidden=true;app.network?.close();app.network=null;app.state=null;app.paused=false;app.placing=null;$('war-dialog').close();$('result-dialog').close();$('confirm-dialog').close();$('connection').innerHTML='<i></i> '+connectionLabel();screen('menu');}
  const ICON_BACK='<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M7 3L2 8l5 5V9.5h4.5a2 2 0 0 1 0 4H10v-1.5h1.5a.5.5 0 0 0 0-1H7V3z" fill="currentColor"/></svg>';
  const ICON_CLOSE='<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" stroke-width="2" stroke-linecap="square"/></svg>';
  function renderActionMenu(p,s){
    const el=$('action-menu');if(!el)return;
    if(!p||app.replay||p.resigned||s.over){el.hidden=true;return;}
    el.hidden=false;
    if(!app.menuStack.length){
      HudDOM.render(el,'<button type="button" class="am-trigger" data-am-open="root">操作</button>');
      return;
    }
    const cur=app.menuStack[app.menuStack.length-1];
    let items='';
    if(cur==='root'){
      items=`<button type="button" class="am-btn am-cat" data-am-push="base"><b>基地</b><small>升本·防御·维修</small></button>`
        +`<button type="button" class="am-btn am-cat" data-am-push="workers"><b>农民</b><small>训练·采集分配</small></button>`
        +`<button type="button" class="am-btn am-cat" data-am-push="build"><b>建筑</b><small>建造·拆除管理</small></button>`;
    }else if(cur==='base'){
      const nextAge=p.age<4?Econ.AGES[p.age]:null;
      const openMount=[6,7].find(sl=>!p.sites.some(e=>e.slot===sl));
      const castleCost=Econ.buildCost(p,'castle'),bombardCost=Econ.buildCost(p,'bombard');
      items=`<button type="button" class="am-btn am-accent" data-am-age ${p.age>=4||p.research?'disabled':''}><b>${p.age>=4?'时代 IV':p.research?'升本中 '+Math.max(0,Math.ceil(p.research.ready-s.time))+'s':'升时代 '+numerals[p.age+1]}</b><small>${p.age>=4?'已满级':p.research?'升级中':costHTML(nextAge)}</small></button>`
        +`<button type="button" class="am-btn" data-am-build="castle" data-am-slot="${openMount??6}" ${p.age<2||openMount==null?'disabled':''}><b>加装箭槽</b><small>${p.age<2?'时代II':openMount==null?'槽满':costHTML(castleCost)}</small></button>`
        +`<button type="button" class="am-btn" data-am-build="bombard" data-am-slot="${openMount??6}" ${p.age<3||openMount==null?'disabled':''}><b>加装炮槽</b><small>${p.age<3?'时代III':openMount==null?'槽满':costHTML(bombardCost)}</small></button>`
        +`<button type="button" class="am-btn" data-am-push="repair"><b>维修基地</b><small>无消耗</small></button>`;
    }else if(cur==='repair'){
      const repCnt=p.workers.filter(w=>w.job==='repair').length;
      items=`<button type="button" class="am-btn" data-am-repair="1"><b>派 1 人</b><small>45耐久/秒</small></button>`
        +`<button type="button" class="am-btn am-accent" data-am-repair="3"><b>派 3 人</b><small>135耐久/秒</small></button>`
        +`<button type="button" class="am-btn" data-am-repair="${Math.min(100,p.workers.length)}"><b>全员维修</b><small>当前 ${repCnt} 人</small></button>`;
    }else if(cur==='workers'){
      const wp=Econ.workerPrice(p);
      items=`<button type="button" class="am-btn am-accent" data-am-worker><b>训练农民</b><small>${costHTML(wp)}</small></button>`
        +Econ.TYPES.map(k=>{
          const cnt=p.workers.filter(w=>w.job===k).length;
          return `<div class="am-step" data-key="ams-${k}"><button type="button" data-am-minus="${k}" ${cnt<=0?'disabled':''}>−</button><span><i class="res ${k}"></i><b>${cnt}</b></span><button type="button" class="am-plus" data-am-plus="${k}">+</button></div>`;
        }).join('');
    }else if(cur==='build'){
      items=['house','barracks','town_center','mill'].map(kind=>{
        const d=Econ.BUILDINGS[kind],locked=d.age>p.age;
        return `<button type="button" class="am-btn" data-am-pick-build="${kind}" ${locked?'disabled':''}><b>${d.name}</b><small>${locked?'时代'+numerals[d.age]:costHTML(Econ.buildCost(p,kind))}</small></button>`;
      }).join('')
        +(p.sites.length?`<button type="button" class="am-btn am-warn" data-am-push="manage"><b>拆除/续建</b><small>${p.sites.length} 座</small></button>`:'');
    }else if(cur.startsWith('slot:')){
      const kind=cur.slice(5),d=Econ.BUILDINGS[kind];
      const open=Econ.availableSlots(kind).filter(sl=>!p.sites.some(e=>e.slot===sl));
      items=open.length
        ?open.map(sl=>`<button type="button" class="am-btn am-accent" data-am-build="${kind}" data-am-slot="${sl}"><b>${d.name} · 阵位${sl+1}</b><small>${costHTML(Econ.buildCost(p,kind))}</small></button>`).join('')
        :`<span class="am-empty">无空闲阵位</span>`;
    }else if(cur==='manage'){
      items=p.sites.length
        ?p.sites.map(site=>{
          const def=Econ.BUILDINGS[site.kind],paused=!site.done&&!p.workers.some(w=>w.site===site.id&&w.job==='build');
          return `<div class="am-site" data-key="amm-${site.id}"><span>${def.name}${site.done?'':' '+Math.floor(site.progress*100)+'%'}</span>${paused?`<button type="button" class="am-accent" data-am-resume="${site.id}">续建</button>`:''}<button type="button" class="am-danger" data-am-demolish="${site.id}">${site.done?'拆除':'撤销'}</button></div>`;
        }).join('')
        :`<span class="am-empty">暂无建筑</span>`;
    }
    const nav=`<div class="am-nav">${app.menuStack.length>1?`<button type="button" class="am-icon" data-am-back title="返回上一级" aria-label="返回上一级">${ICON_BACK}</button>`:''}<button type="button" class="am-icon am-close" data-am-close title="收起操作" aria-label="收起操作">${ICON_CLOSE}</button></div>`;
    HudDOM.render(el,`<div class="am-bar"><div class="am-items">${items}</div>${nav}</div>`);
  }
  function wheelHTML(items,centerAttr,centerLabel,centerTitle){
    const n=items.length;
    const nodes=items.map((it,i)=>{
      const rad=(-90+i*360/n)*Math.PI/180;
      const style=`--dx:${Math.cos(rad).toFixed(3)};--dy:${Math.sin(rad).toFixed(3)}`;
      return `<button type="button" class="wheel-node ${it.cls||''}" ${it.attrs} style="${style}" ${it.disabled?'disabled':''} title="${escape(it.tip||it.label)}"><b>${it.label}</b>${it.sub?`<small>${it.sub}</small>`:''}</button>`;
    }).join('');
    return `<div class="scene-wheel"><i class="wheel-ring" aria-hidden="true"></i><button type="button" class="wheel-hub" ${centerAttr} title="${escape(centerTitle)}">${centerLabel}</button>${nodes}</div>`;
  }
  function syncSceneOverlay(p,s){
    const overlay=$('scene-overlay'),pop=$('scene-popover'),canvas=$('battle-canvas');
    if(!overlay||!pop||!canvas)return;
    if(!p||app.replay||p.resigned||s.over){overlay.hidden=true;pop.hidden=true;return;}
    overlay.hidden=false;
    const bf=canvas.parentElement.getBoundingClientRect(),cv=canvas.getBoundingClientRect();
    let drawW=cv.width,drawH=cv.height,offX=0,offY=0;
    if(cv.width>0&&cv.height>0){
      const scale=Math.min(cv.width/Renderer.W,cv.height/Renderer.H);
      drawW=Renderer.W*scale;drawH=Renderer.H*scale;
      offX=(cv.left-bf.left)+(cv.width-drawW)/2;offY=(cv.top-bf.top)+(cv.height-drawH);
      overlay.style.left=offX+'px';overlay.style.top=offY+'px';overlay.style.width=drawW+'px';overlay.style.height=drawH+'px';
    }
    const px=wx=>(wx/Renderer.W*100).toFixed(2)+'%';
    const py=wy=>(wy/Renderer.H*100).toFixed(2)+'%';
    const toStage=(wx,wy)=>({x:offX+wx/Renderer.W*drawW,y:offY+wy/Renderer.H*drawH});
    const gy=Renderer.groundY(p.row),dir=p.team==='hk'?1:-1;
    const active=app.sceneMenu;
    const spots=[];

    // 1) Four direct-click resource zones (hit area over actual trees/food/gold/stone + quiet count badge)
    for(const k of Econ.TYPES){
      const rx=Econ.resourceX(p,k),ry=gy-4;
      const cnt=p.workers.filter(w=>w.job===k).length;
      const isOpen=active?.type==='resource'&&active.job===k;
      spots.push(`<button type="button" class="scene-spot res-spot ${isOpen?'is-active':''}" data-key="sp-res-${k}" data-scene-res="${k}" style="left:${px(rx)};top:${py(ry)}" title="${Econ.NAMES[k]} · ${cnt}名农民"><span>${cnt}</span></button>`);
    }
    // 2) Player HQ direct-click target (opens circular radial wheel!)
    const hqOpen=active&&String(active.type).startsWith('hq');
    const hqNeedsRepair=p.baseRuined||p.baseHp<p.baseHpMax*0.85;
    spots.push(`<button type="button" class="scene-spot hq-spot ${hqOpen?'is-active':''} ${p.baseRuined?'is-alert':''}" data-key="sp-hq" data-scene-hq="1" style="left:${px(p.baseX)};top:${py(gy-64)}" title="点击大本营打开轮盘">${p.baseRuined?'<span>修基地</span>':hqNeedsRepair?'<span class="hq-dot"></span>':''}</button>`);
    // 2b) Damaged/ruined allied HQs in 2v2-4v4 can be clicked directly to send repair workers
    for(const ally of s.players){
      if(ally.team!==p.team||ally.seat===p.seat||ally.resigned)continue;
      if(!ally.baseRuined&&ally.baseHp>=ally.baseHpMax*0.95)continue;
      const agy=Renderer.groundY(ally.row);
      const isOpen=active?.type==='ally_hq'&&active.seat===ally.seat;
      spots.push(`<button type="button" class="scene-spot hq-spot ${isOpen?'is-active':''} ${ally.baseRuined?'is-alert':''}" data-key="sp-ally-${ally.seat}" data-scene-ally-hq="${ally.seat}" style="left:${px(ally.baseX)};top:${py(agy-56)}" title="点击协助维修友方基地">${ally.baseRuined?'<span>助修</span>':'<span class="hq-dot"></span>'}</button>`);
    }
    // 3) Six rear build slots + two HQ defense slots (near-invisible when idle, bright when placing or hovered)
    for(let slot=0;slot<8;slot++){
      const sx=slot<6?Econ.slotX(p,slot):p.baseX+dir*42;
      const sy=slot<6?(gy+Econ.slotOffsetY(slot)-22):(gy+Econ.slotOffsetY(slot)+2);
      const site=p.sites.find(e=>e.slot===slot);
      const isOpen=active?.type==='slot'&&active.slot===slot;
      const placingHere=app.placing&&!site&&Econ.availableSlots(app.placing).includes(slot);
      const paused=site&&!site.done&&!p.workers.some(w=>w.site===site.id&&w.job==='build');
      const cls=site?`slot-built ${paused?'is-paused':''}`:`slot-empty ${slot>=6?'is-mount':''} ${placingHere?'is-placing':''}`;
      const label=site?(paused?'!':''):(placingHere?(slot<6?String(slot+1):'槽'+(slot-5)):'');
      const tip=site?`${Econ.BUILDINGS[site.kind].name}（点击管理）`:(slot<6?`后方阵位 ${slot+1}`:`防御槽 ${slot-5}`);
      spots.push(`<button type="button" class="scene-spot ${cls} ${isOpen?'is-active':''}" data-key="sp-slot-${slot}" data-scene-slot="${slot}" style="left:${px(sx)};top:${py(sy)}" title="${tip}">${label}</button>`);
    }
    HudDOM.render(overlay,spots.join(''));

    if(!active){pop.hidden=true;return;}
    pop.hidden=false;
    const isShort=window.innerHeight<=540;
    let mode='wheel',wx=p.baseX,wy=gy-64,body='';

    if(active.type==='resource'){
      mode='stepper';
      const k=active.job,cnt=p.workers.filter(w=>w.job===k).length,idleCnt=p.workers.filter(w=>w.job==='idle').length;
      wx=Econ.resourceX(p,k);wy=gy-28;
      body=`<div class="res-stepper"><button type="button" data-scene-minus="${k}" ${cnt<=0?'disabled':''} aria-label="减少${Econ.NAMES[k]}农民">−</button><span class="rs-mid"><i class="res ${k}"></i><b>${cnt}</b>${idleCnt?`<small>闲${idleCnt}</small>`:''}</span><button type="button" class="rs-plus" data-scene-plus="${k}" aria-label="增加${Econ.NAMES[k]}农民">+</button></div>`;
    }else if(active.type==='hq'){
      const nextAge=p.age<4?Econ.AGES[p.age]:null;
      const openRear=Econ.availableSlots('house').filter(sl=>!p.sites.some(e=>e.slot===sl)).length;
      const openMount=[6,7].filter(sl=>!p.sites.some(e=>e.slot===sl)).length;
      const wq=p.workerQueue.length;
      const repCnt=p.workers.filter(w=>w.job==='repair').length;
      body=wheelHTML([
        {label:p.age>=4?'满级 IV':p.research?'升本中':'升时代 '+numerals[p.age+1],sub:p.age>=4?'':p.research?Math.max(0,Math.ceil(p.research.ready-s.time))+'s':costHTML(nextAge),attrs:'data-scene-age',disabled:p.age>=4||!!p.research,cls:'w-accent'},
        {label:'防御槽',sub:openMount?`空 ${openMount}/2`:'已满·管理',attrs:'data-scene-wheel="hq_mount"'},
        {label:'建建筑',sub:`空位 ${openRear}/6`,attrs:'data-scene-wheel="hq_build"'},
        {label:'训农民',sub:wq?`${Econ.workerPrice(p).food}食 · 队${wq}`:`${Econ.workerPrice(p).food}食`,attrs:'data-scene-worker'},
        {label:'修基地',sub:repCnt?`维修中 ${repCnt}`:(p.baseRuined?'废墟重建':'派农民'),attrs:'data-scene-wheel="hq_repair"',cls:p.baseRuined?'w-danger':''}
      ],'data-scene-close','×','关闭轮盘');
    }else if(active.type==='hq_build'){
      body=wheelHTML(['house','barracks','town_center','mill'].map(kind=>{
        const d=Econ.BUILDINGS[kind],locked=d.age>p.age;
        return {label:d.name,sub:locked?'时代'+numerals[d.age]:costHTML(Econ.buildCost(p,kind)),attrs:`data-scene-place="${kind}"`,disabled:locked};
      }),'data-scene-wheel="hq"','←','返回大本营轮盘');
    }else if(active.type==='hq_mount'){
      const openSlot=[6,7].find(sl=>!p.sites.some(e=>e.slot===sl));
      const items=['castle','bombard'].map(kind=>{
        const d=Econ.BUILDINGS[kind],locked=d.age>p.age||openSlot==null;
        return {label:d.name,sub:d.age>p.age?'时代'+numerals[d.age]:openSlot==null?'槽位已满':costHTML(Econ.buildCost(p,kind)),attrs:`data-scene-build="${kind}" data-scene-build-slot="${openSlot??6}"`,disabled:locked,cls:'w-accent'};
      });
      for(const sl of [6,7]){
        const st=p.sites.find(e=>e.slot===sl);
        if(st)items.push({label:'拆'+Econ.BUILDINGS[st.kind].name,sub:st.done?'返25%':'返75%',attrs:`data-scene-demolish="${st.id}"`,cls:'w-danger'});
      }
      body=wheelHTML(items,'data-scene-wheel="hq"','←','返回大本营轮盘');
    }else if(active.type==='hq_repair'||active.type==='ally_hq'){
      const targetSeat=active.type==='ally_hq'?active.seat:p.seat;
      const target=s.players[targetSeat]||p;
      if(active.type==='ally_hq'){wx=target.baseX;wy=Renderer.groundY(target.row)-56;}
      body=wheelHTML([
        {label:'派 1 人',sub:'45/秒',attrs:`data-scene-repair="1" data-scene-repair-seat="${targetSeat}"`},
        {label:'派 3 人',sub:'135/秒',attrs:`data-scene-repair="3" data-scene-repair-seat="${targetSeat}"`,cls:'w-accent'},
        {label:'全员修',sub:`${p.workers.length}人·修满100%`,attrs:`data-scene-repair="${Math.min(100,p.workers.length)}" data-scene-repair-seat="${targetSeat}"`}
      ],active.type==='hq_repair'?'data-scene-wheel="hq"':'data-scene-close',active.type==='hq_repair'?'←':'×',active.type==='hq_repair'?'返回':'关闭');
    }else if(active.type==='slot'){
      const slot=active.slot,site=p.sites.find(e=>e.slot===slot);
      wx=slot<6?Econ.slotX(p,slot):p.baseX+dir*42;
      wy=slot<6?(gy+Econ.slotOffsetY(slot)-22):(gy+Econ.slotOffsetY(slot)+2);
      if(site){
        mode='micro';
        const def=Econ.BUILDINGS[site.kind];
        const paused=!site.done&&!p.workers.some(w=>w.site===site.id&&w.job==='build');
        body=`<div class="site-micro"><b>${def.name}${site.done?'':' '+Math.floor(site.progress*100)+'%'}</b>${paused?`<button type="button" class="sm-accent" data-scene-resume="${site.id}">续建</button>`:''}<button type="button" class="sm-danger" data-scene-demolish="${site.id}">${site.done?'拆除':'撤销'}</button><button type="button" class="sm-close" data-scene-close aria-label="关闭">×</button></div>`;
      }else{
        const kinds=slot<6?['house','barracks','town_center','mill']:['castle','bombard'];
        body=wheelHTML(kinds.map(kind=>{
          const d=Econ.BUILDINGS[kind],locked=d.age>p.age;
          return {label:d.name,sub:locked?'时代'+numerals[d.age]:costHTML(Econ.buildCost(p,kind)),attrs:`data-scene-build="${kind}" data-scene-build-slot="${slot}"`,disabled:locked};
        }),'data-scene-close','×','关闭轮盘');
      }
    }

    pop.dataset.mode=mode;
    HudDOM.render(pop,body);
    const pt=toStage(wx,wy);
    if(mode==='wheel'){
      const pad=isShort?86:104;
      const cx=Math.max(pad,Math.min(bf.width-pad,pt.x));
      const cy=Math.max(pad,Math.min(bf.height-pad,pt.y));
      pop.style.left=cx+'px';pop.style.top=cy+'px';
    }else{
      const padX=mode==='stepper'?64:84;
      const cx=Math.max(padX,Math.min(bf.width-padX,pt.x));
      const cy=Math.max(24,Math.min(bf.height-24,pt.y-(mode==='stepper'?22:28)));
      pop.style.left=cx+'px';pop.style.top=cy+'px';
    }
  }
  function warHud(p,s){const entry=s.war.teams[p.team],eligible=War.canSummon(s,p),unit=s.units.find(u=>u.id===entry.unitId&&u.hp>0);$('war-trigger').hidden=!eligible;$('war-trigger').firstChild.nodeValue=p.gmBeastReady?'GM 召唤战争巨兽 ':'召唤战争巨兽 ';$('war-trigger').querySelector('small').textContent=p.gmBeastReady?'测试召唤 · 不计战绩':'全队仅一次';$('war-status').textContent=entry.used?`${War.DEFS[entry.kind].name} · ${unit?Math.ceil(unit.hp)+'耐久':'已阵亡'}`:'';if(!eligible&&!app.pendingBeast&&$('war-dialog').open){$('war-dialog').close();app.pendingBeast=null;}const hits=s.players.filter(q=>q.team===p.team&&s.time-(q.lastHitTime??-999)<2.5);$('base-alert').hidden=!hits.length;$('base-alert').textContent=hits.map(q=>`${q.baseRuined?'基地失守，点基地维修':'基地受袭'}：${q.name} ${Math.ceil(q.baseHp)}`).join(' ｜ ');}
  function openWar(){const p=getMe();if(!p||!War.canSummon(app.state,p))return;$('war-dialog').querySelector('h2').textContent=p.gmBeastReady?'GM · 选择战争巨兽':'召唤战争巨兽';$('war-gm-hint').hidden=!p.gmBeastReady;const kinds=Object.keys(War.DEFS).filter(k=>War.DEFS[k].team===p.team);$('war-choices').innerHTML=kinds.map(k=>`<button class="war-choice" data-beast-kind="${k}"><canvas data-war-preview="${k}"></canvas><b>${War.DEFS[k].name}</b><p>${War.DEFS[k].desc}</p><span>确认召唤</span></button>`).join('');for(const c of $('war-choices').querySelectorAll('canvas'))WarArt.preview(c,c.dataset.warPreview);$('war-dialog').showModal();}
  function hud(rebuild=false){const s=app.state,p=getMe();if(!s||!p)return;const now=performance.now();if(!rebuild&&now-hudLast<180)return;hudLast=now;warHud(p,s);
    $('clock').textContent=String(Math.floor(s.time/60)).padStart(2,'0')+':'+String(Math.floor(s.time%60)).padStart(2,'0');$('age-label').textContent='时代 '+numerals[p.age]+(p.research?' ↑':'');
    $('research-hud').hidden=!p.research;if(p.research){const r=p.research,progress=Math.max(0,Math.min(100,(s.time-r.started)/(r.ready-r.started)*100));$('research-title').textContent='升级时代 '+numerals[r.age]+' · 基地耐久 +'+Econ.ageHp[r.age];$('research-time').textContent=Math.ceil(r.ready-s.time)+'s · '+Math.floor(progress)+'%';$('research-fill').style.width=progress+'%';$('research-progress').setAttribute('aria-valuenow',Math.floor(progress));}else if(s.time-(p.ageCompletedAt??-999)<5){$('battle-notice').textContent='时代 '+numerals[p.age]+' 升级完成';noticeUntil=now+1000;}
    const event=s._events?.filter(e=>e.type==='skill'&&e.data.seat===p.seat).at(-1);if(event&&app.lastSkillEvent!==event.time+'/'+event.data.skill){app.lastSkillEvent=event.time+'/'+event.data.skill;$('battle-notice').textContent='发动：'+SKILLS[event.data.skill].name;noticeUntil=now+3000;}
    const extraSpec=CIVS[p.civId].traits.biomass?`<span class="hs-item" title="生质"><i class="hs-ic">✦</i><b>${p.biomass}</b></span>`:p.civId==='zom_robot'?`<span class="hs-item" title="废料"><i class="hs-ic">⚙</i><b>${p.scrap}</b></span>`:'';
    const hpPct=Math.max(0,p.baseHp/p.baseHpMax*100);
    $('hud-age-badge').textContent=numerals[p.age];
    const armyLanes=Econ.lanes(p,'army').length,armyMax=armyLanes*Econ.laneLimit('army');
    const buildingNow=p.sites.find(e=>!e.done);
    const buildStat=buildingNow?`${Econ.BUILDINGS[buildingNow.kind].name} ${Math.floor(buildingNow.progress*100)}%`:`${p.sites.filter(e=>e.done).length}/8`;
    const ageStat=p.research?`↑${Math.floor(Math.max(0,Math.min(100,(s.time-p.research.started)/(p.research.ready-p.research.started)*100)))}%`:`时代 ${numerals[p.age]}`;
    HudDOM.render($('hud-stats'),
      `<div class="hs-row">${Econ.TYPES.map(k=>`<span class="hs-item" title="${Econ.NAMES[k]}（${p.workers.filter(w=>w.job===k).length}农民）"><i class="res ${k}"></i><b>${Math.round(p[k])}</b><small>${p.workers.filter(w=>w.job===k).length}</small></span>`).join('')}<span class="hs-item hs-hp" title="基地耐久"><i class="hs-ic">♥</i><b>${Math.ceil(p.baseHp)}</b><em class="hs-hpbar"><i style="width:${hpPct}%"></i></em></span></div>`
      +`<div class="hs-row"><span class="hs-item" title="人口 / 上限"><i class="hs-ic">♙</i><b>${p.pop}/${p.popCap}</b></span><span class="hs-item" title="当前时代"><i class="hs-ic">★</i><b>${ageStat}</b></span><span class="hs-item" title="练兵队列（${armyLanes}兵营）"><i class="hs-ic">⚔</i><b>${p.queue.length}/${armyMax}</b></span><span class="hs-item" title="建筑状态"><i class="hs-ic">⚒</i><b>${buildStat}</b></span>${extraSpec}</div>`
    );
    syncSceneOverlay(p,s);
    renderActionMenu(p,s);

    // Compact floating queue chips (only shown while training orders exist; 1-click cancel)
    const qs=$('queue-strip');
    const chips=[];
    for(const lane of Econ.lanes(p,'army')){
      const list=Econ.orders(p,'army').filter(q=>q.laneId===lane.id),act=list[0];
      if(!act)continue;
      const pct=Math.max(0,Math.min(100,(s.time-act.started)/act.duration*100));
      chips.push(`<span class="q-pill" data-key="qa-${lane.id}"><i style="width:${pct}%"></i><b>${escape(CIVS[p.civId].units[act.unitId].name)}${list.length>1?' ×'+list.length:''}</b><small>${Math.max(0,act.ready-s.time).toFixed(1)}s</small><button type="button" data-cancel-order="${act.id}" data-training-kind="army" aria-label="取消士兵训练" ${app.replay?'disabled':''}>×</button></span>`);
    }
    for(const lane of Econ.lanes(p,'worker')){
      const list=Econ.orders(p,'worker').filter(q=>q.laneId===lane.id),act=list[0];
      if(!act)continue;
      const pct=Math.max(0,Math.min(100,(s.time-act.started)/act.duration*100));
      chips.push(`<span class="q-pill" data-key="qw-${lane.id}"><i style="width:${pct}%"></i><b>农民${list.length>1?' ×'+list.length:''}</b><small>${Math.max(0,act.ready-s.time).toFixed(1)}s</small><button type="button" data-cancel-order="${act.id}" data-training-kind="worker" aria-label="取消农民训练" ${app.replay?'disabled':''}>×</button></span>`);
    }
    qs.hidden=!chips.length;
    if(chips.length)HudDOM.render(qs,chips.join(''));

    // Unified bottom combat strip: 7 units + 3 skills (zero tabs, zero scrollbars)
    const unitsRoot=$('combat-units');
    if(unitsRoot.dataset.civ!==p.civId){
      HudDOM.render(unitsRoot,Object.entries(CIVS[p.civId].units).map(([id,u],i)=>`<button type="button" class="unit-button" data-spawn="${id}" title="${escape(u.desc)}\n血 ${u.hp} · 攻 ${u.dmg} · 人口 ${u.pop}"><canvas data-portrait="${p.civId}" data-unit="${id}"></canvas><span class="hotkey">${i+1}</span><span class="tier">${numerals[u.tier]}</span><span class="q-badge" hidden></span><strong>${escape(u.name)}</strong><div class="unit-cost">${costHTML(Econ.unitCost(u))}</div><em class="unit-prog"></em></button>`).join(''));
      unitsRoot.dataset.civ=p.civId;
      portraits(unitsRoot);
    }
    unitsRoot.querySelectorAll('[data-spawn]').forEach(b=>{
      const uid=b.dataset.spawn,u=CIVS[p.civId].units[uid];
      b.classList.toggle('locked',u.tier>p.age);
      b.disabled=app.replay||p.resigned||!Econ.lanes(p,'army').length||u.tier>p.age;
      const queued=p.queue.filter(q=>q.unitId===uid);
      const badge=b.querySelector('.q-badge');
      badge.hidden=!queued.length;if(queued.length)badge.textContent='×'+queued.length;
      const activeOrder=Econ.lanes(p,'army').map(l=>Econ.orders(p,'army').find(q=>q.laneId===l.id)).find(q=>q&&q.unitId===uid);
      b.querySelector('.unit-prog').style.width=activeOrder?Math.max(0,Math.min(100,(s.time-activeOrder.started)/activeOrder.duration*100))+'%':'0%';
    });
    const skillsRoot=$('combat-skills');
    HudDOM.render(skillsRoot,CIVS[p.civId].skills.map(id=>{
      const d=SKILLS[id],cd=Sim.skillCdRemain(p,d,s.time),ready=!app.replay&&!p.resigned&&p.age>=d.age&&cd<=0&&p.energy>=d.cost;
      return `<button type="button" class="skill-chip ${ready?'is-ready':''}" data-key="sk-${id}" data-skill="${id}" ${!ready?'disabled':''} title="${escape(d.name)}：${escape(d.desc)}"><strong>${escape(d.name)}</strong><small>${p.age<d.age?'时代'+numerals[d.age]:cd>0?Math.ceil(cd)+'s':`${Math.floor(p.energy)}/${d.cost}`}</small></button>`;
    }).join(''));
    if(app.replay)$('war-trigger').hidden=true;
  }
  function placement(slot){if(!app.placing||app.pendingBuild)return;const r=dispatch({op:'construct',kind:app.placing,slot});if(r.ok){if(r.pending)app.pendingBuild={id:r.requestId,slot,kind:app.placing};else{app.placing=null;$('placing-label').hidden=true;}hud(true);}}
  async function finished(){if(app.replay||app.ended||app.aborted)return;stopRecording('finished');app.ended=true;$('war-dialog').close();const s=app.state,p=getMe();const r=Progress.finish(s,app.seat,app.lastConfig.ranked);$('result-title').textContent=r.win?'防线仍在，黎明将至。':'防线失守，城市未眠。';$('result-subtitle').textContent=`${CIVS[p.civId].name} · ${s.mode} · ${r.win?'胜利':'败北'}${r.gm?' · GM测试局':r.ranked?' · 胜点 '+(r.delta>=0?'+':'')+r.delta:''}`;$('result-metrics').innerHTML=[['作战用时',Math.floor(r.time/60)+'m '+r.time%60+'s'],['击杀',r.kills],['部署部队',r.units],['采集资源',r.gathered],['农民',r.workers],['时代',numerals[r.age]],['建筑',p.buildingsBuilt],['排位胜点',r.score]].map(([label,value])=>`<div class="metric"><small>${label}</small><b>${value}</b></div>`).join('');$('result-watch').hidden=!app.lastReplay;$('result-replay').hidden=!app.local;$('result-dialog').showModal();tone(r.win?'win':'click');await saveResult();}
  async function saveResult(){const gm=!!app.state?.gmUsed;const replaySave=await app.replaySavePromise;const replayText=replaySave?(replaySave.local?' · 回放已保存到本机（最近5场）':' · 回放暂存本页，可立即导出'):'';
    if(gm){$('save-status').textContent='GM测试局，不记录战绩、胜点或排行榜。'+replayText;$('retry-save').hidden=true;return;}$('save-status').textContent='正在保存作战记录…';$('retry-save').hidden=true;try{const r=await Progress.save();const plat=Progress.platformName();$('save-status').textContent=(r.local?(r.reason||'作战记录已保存到本机。登录 '+plat+' 可使用云端记录。'):(r.platform==='toy'?'作战记录与排位胜点已同步到 B站 Toy 云端。':'胜点、统计与对局历史已同步到 GameHub。'))+replayText;}catch(e){$('save-status').textContent='记录已留在本机，云端保存失败：'+e.message+replayText;$('retry-save').hidden=false;}}
  function networkEvent(type,data){
    if(type==='room'){$('lobby-code').textContent=data.code;screen('lobby');$('connection').innerHTML='<i></i> 房间 '+escape(data.code);}
    else if(type==='lobby'){renderLobby();}
    else if(type==='start'){start(data.config,data.seat,false);}
    else if(type==='frame'){
      const s=app.state;if(!s||app.aborted)return;if(data.from!==s.tick||data.to<s.tick||data.to-s.tick>120){networkEvent('fatal',{error:'同步帧范围异常，本局不计排位。'});return;}
      let index=0;while(s.tick<data.to){while(data.actions[index]?.tick===s.tick){Sim.applyAction(s,data.actions[index].a);index++;}Sim.tickSim(s,Sim.DT);}if(s.over)finished();
    }else if(type==='actionResult'){if(app.pendingGM===data.requestId){app.pendingGM=null;if(data.ok){hud(true);openWar();}}if(app.pendingBeast===data.requestId){app.pendingBeast=null;$('war-dialog').close();}if(app.pendingBuild?.id===data.requestId){const kind=app.pendingBuild.kind;app.pendingBuild=null;if(data.ok&&app.placing===kind){app.placing=null;$('placing-label').hidden=true;}}if(!data.ok)toast(data.error);hud(true);}
    else if(type==='error'||type==='actionError')toast(data.error);
    else if(type==='fatal'){if(app.state?.over||app.aborted)return;stopRecording('disconnect');app.aborted=true;app.paused=true;app.network?.close();toast(data.error);$('battle-notice').textContent=data.error;$('pause-label').textContent='联机中止 · 本局不计排位';$('pause-label').hidden=false;if(app.screen==='lobby'){leaveBattle();toast(data.error);}else{$('resign').textContent='返回菜单';}}
  }
  async function enterRoom(create){if(window.ToyBridge?.isToyEnv()){toast('B站 Toy 版支持 1v1–4v4 单人征战与云端排位榜');return;}try{if(app.state&&!app.state.over)return;app.network?.close();app.network=new BattleNet(networkEvent);toast('正在连接 GameHub 房间服务…');if(create)await app.network.create(app.size,app.ranked);else await app.network.join($('room-code').value.trim().toUpperCase());}catch(e){toast(e.message);app.network?.close();app.network=null;}}
  function renderLobby(){const net=app.network,l=net?.lobby;if(!l)return;screen('lobby');$('lobby-code').textContent=net.room?.code||'';$('lobby-mode').textContent=`${l.size}v${l.size} · 最多 ${l.size*2}人`;$('lobby-rule').textContent=l.ranked?'排位赛':'标准战';
    for(const side of ['hk','zom'])$(side+'-seats').innerHTML=l.players.map((p,i)=>({p,i})).filter(({i})=>(i<l.size?'hk':'zom')===side).map(({p,i})=>`<div class="seat">${p?`<canvas data-portrait="${p.civId}"></canvas><div class="seat-info"><b>${escape(p.name)}${p.clientId===net.me?' · 你':''}</b><small>${escape(CIVS[p.civId].name)}</small></div><span class="ready-mark">${p.ready?'已准备':'等待准备'}</span>${net.host&&p.isAI?`<button data-remove-bot="${i}">移除</button>`:''}`:`<div class="seat-info"><b>空位 ${i+1}</b><small>等待指挥官加入</small></div>${net.host?`<select aria-label="添加AI文明" data-add-bot="${i}"><option value="">添加AI</option>${options(side==='hk'?HK_CIVS:ZOM_CIVS,'')}</select>`:''}`}</div>`).join('');
    const me=l.players[net.mySeat];if(me){$('lobby-civ').innerHTML=options(me.team==='hk'?HK_CIVS:ZOM_CIVS,me.civId);$('lobby-team').value=me.team;$('lobby-ready').textContent=me.ready?'取消准备':'准备';}
    $('lobby-start').hidden=!net.host;$('lobby-start').disabled=l.players.some(p=>!p||!p.ready);$('lobby-tip').textContent=net.host?'填满座位，等待所有玩家准备后开局。':'选择文明并准备，等待房主开局。';portraits($('lobby'));
  }
  function codex(){screen('codex');$('codex-factions').innerHTML=['hk','zom'].map(side=>`<h2>${side==='hk'?'帝国守军':'僵尸阵营'}</h2><div class="codex-group">${(side==='hk'?HK_CIVS:ZOM_CIVS).map(id=>{const c=CIVS[id];return `<article class="codex-card panel"><div class="codex-title"><canvas data-portrait="${id}"></canvas><div><h3>${escape(c.name)}</h3></div></div><p>${escape(c.desc)}</p><div class="roster">${Object.entries(c.units).map(([uid,u])=>`<div class="roster-unit" title="${escape(u.desc)} · 生命${u.hp} 伤害${u.dmg}"><canvas data-portrait="${id}" data-unit="${uid}"></canvas><span>${escape(u.name)}</span><small>时代 ${numerals[u.tier]} · 人口 ${u.pop}</small></div>`).join('')}</div></article>`;}).join('')}</div>`).join('');portraits($('codex'));}
  async function rank(forceRefresh=false){screen('rank');$('rank-title').textContent=Progress.title(Progress.score());$('rank-points').textContent=Progress.score()+' 胜点 · '+(Progress.online()?'云端档案':'本机档案');$('rank-refresh').hidden=!window.ToyBridge?.available();$('rank-list').innerHTML='<div class="empty">正在读取荣耀榜…</div>';
    const history=await Progress.loadHistory();$('history-list').innerHTML=history.length?history.map(r=>`<div class="history-row"><span class="${r.win?'win':'loss'}">${r.win?'胜利':'败北'}</span><span>${escape(CIVS[r.civId]?.name||r.civId)}</span><span>${escape(r.mode)} / ${r.ranked?'排位':'标准'}</span><span>击杀 ${r.kills}</span><span>${r.time}秒</span><span>${r.at.slice(5,16).replace('T',' ')}</span></div>`).join(''):'<div class="empty">尚无作战记录。第一条防线正等着你。</div>';
    try{const b=await Progress.board(forceRefresh);if(b?.mine)$('rank-points').textContent=Progress.score()+' 胜点 · 全服第 '+b.mine.rank+' 名 · '+(Progress.online()?'云端档案':'本机档案');const totalHint=Number.isFinite(b?.total)&&b.total>0?`<div class="hint" style="margin-bottom:8px">共 ${b.total} 位指挥官上榜</div>`:'';$('rank-list').innerHTML=b?.top?.length?totalHint+b.top.map((r,i)=>`<div class="rank-row"><span class="pos">${r.rank||i+1}</span><span class="who">${escape(r.nickname||r.username||r.name||'指挥官')}</span><span class="score">${Progress.title(r.score)} · ${r.score}点</span></div>`).join(''):`<div class="empty">${Progress.online()||window.ToyBridge?.available()?'荣耀榜尚无记录。完成一场排位，留下你的名字。':'登录 '+Progress.platformName()+' 后可查看全服荣耀榜。'}</div>`;}catch(e){$('rank-list').innerHTML='<div class="empty">荣耀榜暂时不可用：'+escape(e.message||'请稍后重试')+'</div>';}
  }
  $('sizes').onclick=e=>{const b=e.target.closest('[data-size]');if(!b)return;app.size=Number(b.dataset.size);$('sizes').querySelectorAll('button').forEach(x=>x.classList.toggle('selected',x===b));};
  $('rules').onclick=e=>{const b=e.target.closest('[data-ranked]');if(!b)return;app.ranked=b.dataset.ranked==='true';$('rules').querySelectorAll('button').forEach(x=>x.classList.toggle('selected',x===b));};
  $('sides').onclick=e=>{const b=e.target.closest('[data-side]');if(!b)return;app.side=b.dataset.side;app.civ=app.side==='hk'?'hk_police':'zom_classic';app.enemy=app.side==='hk'?'zom_classic':'hk_police';setup();};
  $('civ-grid').onclick=e=>{const b=e.target.closest('[data-civ]');if(b){app.civ=b.dataset.civ;setup();tone();}};$('enemy-civ').onchange=e=>app.enemy=e.target.value;
  $('local-start').onclick=startLocal;$('create-room').onclick=()=>enterRoom(true);$('join-room').onclick=()=>enterRoom(false);$('room-code').onkeydown=e=>{if(e.key==='Enter')enterRoom(false);};
  $('leave-room').onclick=()=>{app.network?.close();app.network=null;screen('menu');$('connection').innerHTML='<i></i> '+connectionLabel();};
  $('lobby-ready').onclick=()=>app.network.ready();$('lobby-start').onclick=()=>{try{app.network.start();}catch(e){toast(e.message);}};
  $('lobby-civ').onchange=e=>app.network.choose(e.target.value,$('lobby-team').value);$('lobby-team').onchange=e=>{const id=e.target.value==='hk'?'hk_police':'zom_classic';app.network.choose(id,e.target.value);};
  $('lobby').onchange=e=>{if(e.target.matches('[data-add-bot]')&&e.target.value)app.network.bot(Number(e.target.dataset.addBot),e.target.value);};$('lobby').onclick=e=>{const b=e.target.closest('[data-remove-bot]');if(b)app.network.bot(Number(b.dataset.removeBot),null);};
  $('war-trigger').onclick=openWar;$('war-choices').onclick=e=>{const b=e.target.closest('[data-beast-kind]');if(!b||app.pendingBeast)return;const r=dispatch({op:'summon_beast',kind:b.dataset.beastKind});if(r.pending){app.pendingBeast=r.requestId;for(const button of $('war-choices').querySelectorAll('button'))button.disabled=true;}else if(r.ok)$('war-dialog').close();};
  $('combat-bar').onclick=e=>{
    const b=e.target.closest('button');if(!b||b.disabled)return;
    const p=getMe();if(!p||p.resigned){toast('你已退出战斗。');return;}
    if(b.dataset.spawn)dispatch({op:'spawn',unit:b.dataset.spawn,laneId:app.armyLane});
    else if(b.dataset.skill)dispatch({op:'skill',skill:b.dataset.skill});
    hud(true);
  };
  $('queue-strip').onclick=e=>{
    const b=e.target.closest('[data-cancel-order]');if(!b||b.disabled)return;
    dispatch({op:'cancel_training',kind:b.dataset.trainingKind,orderId:Number(b.dataset.cancelOrder)});
    hud(true);
  };
  $('battle-canvas').onclick=e=>{if(app.sceneMenu&&!app.placing){app.sceneMenu=null;hud(true);return;}if(!app.placing)return;const r=e.currentTarget.getBoundingClientRect();const scale=Math.min(r.width/Renderer.W,r.height/Renderer.H),offsetX=(r.width-Renderer.W*scale)/2,offsetY=(r.height-Renderer.H*scale);const x=(e.clientX-r.left-offsetX)/scale,y=(e.clientY-r.top-offsetY)/scale;const p=getMe();const candidates=Econ.availableSlots(app.placing).filter(i=>!p.sites.some(s=>s.slot===i)).map(i=>({i,x:Econ.slotX(p,i),y:Renderer.groundY(p.row)+Econ.slotOffsetY(i)})).filter(v=>Math.abs(x-v.x)<23&&Math.abs(y-(v.y-15))<30).sort((a,b)=>Math.hypot(a.x-x,a.y-15-y)-Math.hypot(b.x-x,b.y-15-y));if(candidates[0])placement(candidates[0].i);};
  $('action-menu').onclick=e=>{
    const b=e.target.closest('button');if(!b||b.disabled)return;e.stopPropagation();
    const p=getMe();if(!p||app.replay||p.resigned)return;
    if(b.dataset.amOpen){app.menuStack=[b.dataset.amOpen];app.sceneMenu=null;tone();}
    else if(b.dataset.amPush){app.menuStack.push(b.dataset.amPush);tone();}
    else if(b.hasAttribute('data-am-back')){app.menuStack.pop();if(!app.menuStack.some(x=>x.startsWith('slot:'))){app.placing=null;$('placing-label').hidden=true;}tone();}
    else if(b.hasAttribute('data-am-close')){app.menuStack=[];app.placing=null;$('placing-label').hidden=true;tone();}
    else if(b.hasAttribute('data-am-age')){const r=dispatch({op:'age'});if(r.ok)app.menuStack=[];}
    else if(b.dataset.amRepair){const r=dispatch({op:'repair_base',targetSeat:p.seat,count:Number(b.dataset.amRepair)});if(r.ok)app.menuStack=[];}
    else if(b.hasAttribute('data-am-worker')){dispatch({op:'worker',laneId:app.workerLane});}
    else if(b.dataset.amPlus){dispatch({op:'assign',job:b.dataset.amPlus});}
    else if(b.dataset.amMinus){const w=p.workers.find(w=>w.job===b.dataset.amMinus);if(w)dispatch({op:'assign',workerId:w.id,job:'idle'});}
    else if(b.dataset.amPickBuild){
      const kind=b.dataset.amPickBuild;
      app.menuStack.push('slot:'+kind);
      app.placing=kind;$('placing-label').hidden=false;tone();
    }else if(b.dataset.amBuild){
      const r=dispatch({op:'construct',kind:b.dataset.amBuild,slot:Number(b.dataset.amSlot)});
      if(r.ok){app.menuStack=[];app.placing=null;$('placing-label').hidden=true;}
    }else if(b.dataset.amDemolish){dispatch({op:'demolish',siteId:Number(b.dataset.amDemolish)});}
    else if(b.dataset.amResume){dispatch({op:'resume',siteId:Number(b.dataset.amResume)});}
    hud(true);
  };
  $('scene-overlay').onclick=e=>{
    const btn=e.target.closest('button');if(!btn)return;e.stopPropagation();
    const p=getMe();if(!p||app.replay||p.resigned)return;
    if(btn.dataset.sceneRes){
      const job=btn.dataset.sceneRes;
      app.placing=null;$('placing-label').hidden=true;
      app.sceneMenu=app.sceneMenu?.type==='resource'&&app.sceneMenu.job===job?null:{type:'resource',job};
    }else if(btn.dataset.sceneHq){
      app.placing=null;$('placing-label').hidden=true;
      app.sceneMenu=app.sceneMenu&&String(app.sceneMenu.type).startsWith('hq')?null:{type:'hq'};
    }else if(btn.dataset.sceneAllyHq!=null){
      const seat=Number(btn.dataset.sceneAllyHq);
      app.placing=null;$('placing-label').hidden=true;
      app.sceneMenu=app.sceneMenu?.type==='ally_hq'&&app.sceneMenu.seat===seat?null:{type:'ally_hq',seat};
    }else if(btn.dataset.sceneSlot!=null){
      const slot=Number(btn.dataset.sceneSlot);
      if(app.placing&&!p.sites.some(s=>s.slot===slot)&&Econ.availableSlots(app.placing).includes(slot)){placement(slot);return;}
      app.placing=null;$('placing-label').hidden=true;
      app.sceneMenu=app.sceneMenu?.type==='slot'&&app.sceneMenu.slot===slot?null:{type:'slot',slot};
    }
    tone();hud(true);
  };
  $('scene-popover').onclick=e=>{
    const b=e.target.closest('button');if(!b||b.disabled)return;e.stopPropagation();
    const p=getMe();if(!p||app.replay||p.resigned)return;
    if(b.hasAttribute('data-scene-close')){app.sceneMenu=null;hud(true);return;}
    if(b.dataset.sceneWheel){app.sceneMenu={type:b.dataset.sceneWheel};tone();hud(true);return;}
    if(b.dataset.scenePlus){dispatch({op:'assign',job:b.dataset.scenePlus});}
    else if(b.dataset.sceneMinus){const w=p.workers.find(w=>w.job===b.dataset.sceneMinus);if(w)dispatch({op:'assign',workerId:w.id,job:'idle'});}
    else if(b.hasAttribute('data-scene-worker')){dispatch({op:'worker',laneId:app.workerLane});}
    else if(b.hasAttribute('data-scene-age')){const r=dispatch({op:'age'});if(r.ok)app.sceneMenu=null;}
    else if(b.dataset.sceneRepair){const seat=b.dataset.sceneRepairSeat!=null?Number(b.dataset.sceneRepairSeat):p.seat;const r=dispatch({op:'repair_base',targetSeat:seat,count:Number(b.dataset.sceneRepair)});if(r.ok)app.sceneMenu=null;}
    else if(b.dataset.scenePlace){
      const kind=b.dataset.scenePlace;
      const openSlots=Econ.availableSlots(kind).filter(sl=>!p.sites.some(e=>e.slot===sl));
      if(!openSlots.length){toast('没有空闲建筑阵位');}
      else if(openSlots.length===1){const r=dispatch({op:'construct',kind,slot:openSlots[0]});if(r.ok)app.sceneMenu=null;}
      else{app.sceneMenu=null;app.placing=kind;$('placing-label').hidden=false;}
    }
    else if(b.dataset.sceneBuild){const r=dispatch({op:'construct',kind:b.dataset.sceneBuild,slot:Number(b.dataset.sceneBuildSlot)});if(r.ok)app.sceneMenu=null;}
    else if(b.dataset.sceneDemolish){const r=dispatch({op:'demolish',siteId:Number(b.dataset.sceneDemolish)});if(r.ok)app.sceneMenu=null;}
    else if(b.dataset.sceneResume){const r=dispatch({op:'resume',siteId:Number(b.dataset.sceneResume)});if(r.ok)app.sceneMenu=null;}
    hud(true);
  };
  function pause(){if(!app.local||app.aborted)return;app.paused=!app.paused;$('pause').textContent=app.paused?'▶':'Ⅱ';$('pause-label').textContent='已暂停';$('pause-label').hidden=!app.paused;}
  $('pause').onclick=pause;$('speed').onclick=()=>{if(app.local){app.speed=app.speed===1?2:app.speed===2?4:1;$('speed').textContent=app.speed+'×';}};
  $('fullscreen').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});else $('play').requestFullscreen?.().catch(()=>toast('当前环境不支持全屏'));};
  $('resign').onclick=()=>{if(app.replay){ReplayUI.exit();return;}if(app.aborted||app.state?.over)leaveBattle();else $('confirm-dialog').showModal();};$('confirm-resign').onclick=()=>{$('confirm-dialog').close();dispatch({op:'resign'});};
  $('result-home').onclick=leaveBattle;$('result-replay').onclick=()=>{if(app.local){const conf={...app.lastConfig,seed:crypto.getRandomValues(new Uint32Array(1))[0]};start(conf,app.seat,true);}};$('retry-save').onclick=saveResult;
  const syncSoundButtons=()=>{$('sound').textContent=Sound.muted?'♪̸':'♪';$('sound').setAttribute('aria-pressed',String(!Sound.muted));if($('battle-sound'))$('battle-sound').textContent=Sound.muted?'♪̸':'♪';$('music').textContent=Sound.musicOn?'BGM':'BGM̸';$('music').setAttribute('aria-pressed',String(Sound.musicOn));if($('battle-bgm'))$('battle-bgm').textContent=Sound.musicOn?'BGM':'BGM̸';};
  document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$(b.dataset.close).close());$('help').onclick=()=>$('help-dialog').showModal();if($('battle-help'))$('battle-help').onclick=()=>$('help-dialog').showModal();$('sound').onclick=()=>{Sound.setMuted(!Sound.muted);syncSoundButtons();};$('music').onclick=()=>{Sound.setMusic(!Sound.musicOn);syncSoundButtons();};if($('battle-sound'))$('battle-sound').onclick=()=>$('sound').click();if($('battle-bgm'))$('battle-bgm').onclick=()=>$('music').click();syncSoundButtons();
  const goMenu=()=>{if(app.screen==='play')return;app.network?.close();app.network=null;screen('menu');};$('home-link').onclick=e=>{e.preventDefault();goMenu();};$('nav-play').onclick=goMenu;$('nav-codex').onclick=()=>{if(app.screen!=='play'&&app.screen!=='lobby')codex();};$('nav-rank').onclick=()=>{if(app.screen!=='play'&&app.screen!=='lobby')rank(false);};$('rank-refresh').onclick=()=>{if(app.screen==='rank')rank(true);};document.querySelectorAll('.back-menu').forEach(b=>b.onclick=goMenu);
  window.addEventListener('resize',()=>{if(app.screen==='play'&&app.state)syncSceneOverlay(getMe(),app.state);});
  window.addEventListener('keydown',e=>{if(app.screen!=='play'||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)||document.querySelector('dialog[open]'))return;if(app.replay){if(e.code==='Space'){e.preventDefault();pause();}return;}if(e.code==='KeyP'&&!e.ctrlKey&&!e.altKey&&!e.metaKey){if(e.repeat)return;const now=performance.now();if(app.gmPAt&&now-app.gmPAt<=650){app.gmPAt=0;if(app.aborted||app.state?.over)return;if(!app.local&&!app.network?.host){toast('联机GM仅限房主使用');return;}const r=dispatch({op:'gm_beast'});if(r.pending)app.pendingGM=r.requestId;else if(r.ok){hud(true);openWar();}}else app.gmPAt=now;return;}app.gmPAt=0;if(e.key==='Escape'){app.placing=null;app.sceneMenu=null;app.menuStack=[];$('placing-label').hidden=true;hud(true);}else if(e.code==='Space'){e.preventDefault();pause();}else if(e.key.toLowerCase()==='w'){dispatch({op:'worker',laneId:app.workerLane});hud(true);}else if(e.key.toLowerCase()==='b'){app.sceneMenu=app.sceneMenu?.type==='hq_build'?null:{type:'hq_build'};hud(true);}else if(e.key.toLowerCase()==='u'){dispatch({op:'age'});hud(true);}else if(/^[1-7]$/.test(e.key)){const id=Object.keys(CIVS[getMe().civId].units)[Number(e.key)-1];if(id)dispatch({op:'spawn',unit:id,laneId:app.armyLane});}});
  document.addEventListener('visibilitychange',()=>{if(app.local&&app.screen==='play'&&document.hidden&&!app.paused)pause();});
  const hero=Renderer.menu($('hero-canvas'));
  function loop(now){const elapsed=Math.min(now-(app.last||now),app.local?250:2000);app.last=now;
    if(app.screen==='menu'){if(now-heroLast>70){hero.draw();heroLast=now;}}
    if(app.screen==='play'&&app.state){const s=app.state;app.network?.maintain();
      if(app.replay){if(!app.paused&&!app.replaySeeking&&app.replayPlayer){app.acc+=elapsed*app.speed;let n=0;try{while(app.acc>=Sim.DT_MS&&n++<90&&!app.replayPlayer.verified){app.replayPlayer.step();app.acc-=Sim.DT_MS;}if(app.replayPlayer.verified)app.paused=true;}catch(error){app.paused=true;toast(error.message);}}window.ReplayUI?.update();}else if(!app.paused&&!s.over&&!app.aborted&&(app.local||app.network?.host)){
        app.acc+=elapsed*app.speed;let n=0;while(app.acc>=Sim.DT_MS&&n++<90){if(app.local)s.players.filter(p=>p.isAI).forEach(p=>AI.think(s,p,a=>Sim.applyAction(s,a)));else app.network.beforeTick(s);Sim.tickSim(s,Sim.DT);if(!app.local)app.network.afterTick(s);app.acc-=Sim.DT_MS;if(s.over){finished();break;}}
      }
      Renderer.draw($('battle-canvas'),s,{seat:app.seat,placing:app.placing});hud();
      if(noticeUntil&&now>noticeUntil){$('battle-notice').textContent='';noticeUntil=0;}
    }Sound.tick(app.state,app.screen,app.paused||app.aborted||app.replaySeeking);requestAnimationFrame(loop);
  }
  function applyToyUI(){
    if(!window.ToyBridge?.isToyEnv())return;
    const card=document.querySelector('.online-card');
    if(card){
      const canShare=window.ToyBridge.canShare();
      card.innerHTML=`<div class="online-head"><h3>云端排位榜</h3></div><div class="online-actions"><button id="toy-open-rank" class="secondary">查看排位榜</button>${canShare?'<button id="toy-share-btn" class="secondary">分享给好友</button>':''}</div>`;
      $('toy-open-rank').onclick=()=>rank(false);
      if(canShare)$('toy-share-btn').onclick=()=>window.ToyBridge.shareHome().catch(e=>toast(e.message||'分享暂时不可用'));
    }
    const helpItems=document.querySelectorAll('#help-dialog .help-grid article');
    if(helpItems[4]){
      helpItems[4].innerHTML='<b>模式</b><p>支持 1v1–4v4 多路对战、暂停、倍速与单局回放；登录 B站账号自动同步云端存档与排位榜。</p>';
    }
  }
  setup();hero.draw();Sprites.onReady(()=>{hero.draw();portraits($('civ-grid'));});Progress.init().then(()=>{$('connection').innerHTML='<i></i> '+connectionLabel();applyToyUI();});requestAnimationFrame(loop);
  window.HKVZ2={app,dispatch,start,startLocal,toast,escape,networkEvent,setScreen:screen,refreshHUD:hud,leaveBattle,stopRecording};
})();
