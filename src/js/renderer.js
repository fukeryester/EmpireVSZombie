/* Terraria-style 2D pixel battlefield renderer using CC0 / Public Domain sprite atlases. */
window.Renderer = (() => {
  const W = 1800, H = 590, G = 455;
  let backdrop = null;
  const { rect, line, poly } = Pixel;
  const FONT = '"FusionPixel", "Microsoft YaHei", monospace';
  const groundY = (row = 0) => G + 14 + Math.max(0, Math.min(3, row)) * 18;
  const workerPoint = (p, w) => ({ x: w.x, y: groundY(p.row) + 16 + (w.id % 3) * 3 });
  const text = (c, t, x, y, color = '#c7d8d6', size = 12) => {
    c.fillStyle = '#09121a';
    c.font = `${size}px ${FONT}`;
    c.fillText(t, Math.round(x) + 1, Math.round(y) + 1);
    c.fillStyle = color;
    c.fillText(t, Math.round(x), Math.round(y));
  };

  if (typeof Sprites !== 'undefined') {
    Sprites.onReady(() => { backdrop = null; });
  }

  // Each civilization theme maps to a distinct multi-tier Foozle Spire Tower + faction emblem/gateway sprite.
  const BASE_STYLE = {
    finance:    { tower: 't2', crest: 'hq/finance_mod',    flip: false },
    street:     { tower: 't8', crest: 'hq/street_mod',     flip: false },
    police:     { tower: 't1', crest: 'hq/police_mod',     flip: false },
    university: { tower: 't7', crest: 'hq/university_mod', flip: false },
    medieval:   { tower: 't3', crest: 'site/town_center',  flip: false },
    gang:       { tower: 't5', crest: 'hq/gang_mod',       flip: false },
    classic:    { tower: 't6', crest: 'hq/zom_classic',    flip: true  },
    ghost:      { tower: 't5', crest: 'hq/zom_ghost',      flip: true  },
    bio:        { tower: 't7', crest: 'hq/zom_bio',        flip: true  },
    robot:      { tower: 't2', crest: 'hq/robot_mod',      flip: true  },
    necro:      { tower: 't4', crest: 'hq/zom_necro',      flip: true  },
    asym:       { tower: 't6', crest: 'hq/zom_asym',       flip: true  },
  };

  function background() {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const c = canvas.getContext('2d');
    c.imageSmoothingEnabled = false;
    c.fillStyle = '#101d28';
    c.fillRect(0, 0, W, H);
    Sprites.draw(c, 'backdrop/city', 0, 0, W, H, { anchor: 'top-left' });
    return canvas;
  }

  function base(c, p, time) {
    const x = p.baseX, y = groundY(p.row);
    const civ = CIVS[p.civId], z = civ.side === 'zom', dead = p.baseHp <= 0;

    if (p.baseRuined) {
      c.save();
      c.translate(x, y);
      Sprites.draw(c, 'hq/ruins_0', -28, 4, 48, 44);
      Sprites.draw(c, 'hq/ruins_1', 26, 4, 48, 44);
      Sprites.draw(c, 'hq/ruins_col', 0, 2, 34, 52);
      if (p.baseHp > 0) {
        Sprites.draw(c, 'site/scaffold', 0, 0, 86, 86, { alpha: 0.92 });
        rect(c, -34, -96, 68, 7, '#101d26');
        rect(c, -33, -95, 66 * Math.min(1, p.baseHp / p.baseHpMax), 5, '#e2c47a');
      }
      text(c, p.baseHp > 0 ? '重建 ' + Math.floor(p.baseHp / p.baseHpMax * 100) + '% · 保护中' : '废墟 · 可维修', p.baseHp > 0 ? -56 : -34, -104, '#f3c3a8', 11);
      c.restore();
      return;
    }

    c.save();
    c.translate(x, y);
    const hit = Math.max(0, time - (p.lastHitTime ?? -999));
    const jelly = time - (p.jellyStartedAt ?? -999) < 0.65
      ? Math.sin((time - p.jellyStartedAt) * 24) * Math.exp(-(time - p.jellyStartedAt) * 5) * 0.1
      : 0;
    c.scale(1 + jelly, 1 - jelly);
    if (dead) c.globalAlpha = 0.45;

    // Ground shadow
    c.fillStyle = '#08131c88';
    c.beginPath();
    c.ellipse(0, 4, 58, 9, 0, 0, Math.PI * 2);
    c.fill();

    // Age IV radiant aura behind fortress
    if (p.age >= 4) {
      const g = c.createRadialGradient(0, -82, 10, 0, -82, 92);
      g.addColorStop(0, civ.accent + '55');
      g.addColorStop(1, civ.accent + '00');
      c.fillStyle = g;
      c.fillRect(-92, -174, 184, 184);
    }

    const st = BASE_STYLE[civ.theme] || BASE_STYLE.police;
    const lv = Math.min(3, Math.max(1, p.age));
    const towerKey = `tower/${st.tower}_lv${lv}`;
    const towerH = [0, 114, 128, 144, 158][p.age] || 120;

    // Main pixel fortress tower sprite
    Sprites.fitHeight(c, towerKey, 0, 4, towerH, { maxW: 112, flipX: st.flip });

    // Faction emblem / gateway sprite mounted on base front
    const crestY = p.age >= 3 ? -32 : -24;
    if (st.crest) {
      Sprites.fitHeight(c, st.crest, 0, crestY + 26, p.age >= 4 ? 44 : 36, { maxW: 48 });
    }

    // Age IV apex upgrade turret crown & twin banners
    if (p.age >= 4) {
      Sprites.fitHeight(c, z ? 'war/portal_0' : 'turret/bombard', 0, -towerH + 14, 38, { maxW: 44 });
    }

    // Hit highlight box
    if (hit < 2) {
      c.strokeStyle = '#f28c7a';
      c.lineWidth = 3;
      c.strokeRect(-58, -towerH - 8, 116, towerH + 14);
    }

    // Shield effect
    if ((p.baseShieldUntil || 0) > time) {
      c.strokeStyle = '#9fe2cc';
      c.lineWidth = 3;
      c.strokeRect(-60, -towerH - 10, 120, towerH + 18);
    }

    // Mounted base defense slots (real Foozle pixel crossbow & cannon sprites!)
    for (const mount of p.sites.filter(s => Econ.BUILDINGS[s.kind].mounted)) {
      const yy = Econ.slotOffsetY(mount.slot);
      const dir = p.team === 'hk' ? 1 : -1;
      const mx = dir * 42;
      if (!mount.done) {
        Sprites.fitHeight(c, 'site/scaffold', mx, yy + 14, 28, { maxW: 30 });
        rect(c, mx - 12, yy + 16, 24, 4, '#13242d');
        rect(c, mx - 12, yy + 16, 24 * mount.progress, 4, '#e0c078');
        continue;
      }
      const recoil = time - (mount.lastShot ?? -999) < 0.14 ? -dir * 4 : 0;
      const turretKey = mount.kind === 'bombard' ? 'turret/bombard' : 'turret/castle';
      Sprites.fitHeight(c, turretKey, mx + recoil, yy + 16, 36, { maxW: 42, flipX: dir < 0 });
      if (time - (mount.lastShot ?? -999) < 0.14) {
        Sprites.draw(c, 'fx/fire_0', mx + dir * 20, yy - 2, 18, 12, { anchor: 'center', flipX: dir < 0 });
      }
    }

    // Age tag & HP bar
    text(c, 'AGE ' + ['', 'I', 'II', 'III', 'IV'][p.age], -22, -towerH - 12, civ.accent, 11);
    rect(c, -45, 13, 90, 6, '#0d1a24');
    rect(c, -44, 14, 88 * Math.max(0, p.baseHp / p.baseHpMax), 4, z ? '#d8827d' : '#7fd1b8');
    c.restore();

    text(c, p.name.slice(0, 13) + ' · 城镇中心', x - 44, y + 34, p.baseHp > 0 ? '#cad8d3' : '#7d8686', 11);
  }

  function site(c, p, s, time) {
    if (Econ.BUILDINGS[s.kind].mounted) return;
    const y = groundY(p.row) + Econ.slotOffsetY(s.slot);
    const def = Econ.BUILDINGS[s.kind];
    c.save();
    c.translate(s.x, y);

    // Subtle ground shadow
    c.fillStyle = '#08131c77';
    c.beginPath();
    c.ellipse(0, 3, 24, 5, 0, 0, Math.PI * 2);
    c.fill();

    if (!s.done) {
      Sprites.fitHeight(c, 'site/scaffold', 0, 4, 44, { maxW: 46 });
      rect(c, -22, -46, 44, 5, '#13222b');
      rect(c, -21, -45, 42 * s.progress, 3, '#e2c47a');
    } else {
      const spriteMap = {
        house: 'site/house',
        barracks: 'site/barracks',
        town_center: 'site/town_center',
        mill: 'site/mill',
      };
      Sprites.fitHeight(c, spriteMap[s.kind] || 'site/house', 0, 4, 44, { maxW: 52 });
    }
    c.restore();

    if (!s.done) text(c, def.name + ' ' + Math.floor(s.progress * 100) + '%', s.x - 28, y - 50, '#e2c47a', 10);
    else if (s.kind === 'barracks' || s.kind === 'town_center') text(c, def.name, s.x - 18, y - 48, '#c5d8c8', 10);
  }

  function resources(c, p) {
    if (p.resigned) return;
    const y = groundY(p.row);
    for (let i = 0; i < 4; i++) {
      const x = Econ.resourceX(p, Econ.TYPES[i]);
      c.save();
      c.translate(x, y);
      c.fillStyle = '#08131c70';
      c.beginPath();
      c.ellipse(0, 2, 18, 4, 0, 0, Math.PI * 2);
      c.fill();

      if (i === 0) {
        Sprites.fitHeight(c, 'res/food2', -8, 2, 26, { maxW: 28 });
        Sprites.fitHeight(c, 'res/food', 8, 4, 28, { maxW: 30 });
      } else if (i === 1) {
        Sprites.fitHeight(c, 'res/wood2', -10, 2, 42, { maxW: 38 });
        Sprites.fitHeight(c, 'res/wood', 9, 4, 46, { maxW: 42 });
      } else if (i === 2) {
        Sprites.fitHeight(c, 'res/gold', 0, 4, 34, { maxW: 38 });
      } else {
        Sprites.fitHeight(c, 'res/stone', 0, 4, 30, { maxW: 42 });
      }
      c.restore();
      text(c, Econ.NAMES[Econ.TYPES[i]], x - 12, y + 18, ['#e0ae90', '#9ac49b', '#e5c678', '#acc2c8'][i], 10);
    }
  }

  function worker(c, p, w, time) {
    const y = workerPoint(p, w).y;
    const state = w.phase === 'walk' ? 'walk' : w.phase === 'work' ? 'work' : 'idle';
    const frame = Math.floor(time * (state === 'work' ? 9 : 10) + w.id) % (state === 'work' ? 6 : 8);
    c.save();
    c.translate(w.x, y);
    const scale = 0.78 * (p.civId === 'zom_asym' ? 1.05 : 1);
    c.scale(scale, scale);
    Pixel.draw(c, p.civId, '__worker_' + w.job, 0, 0, 74, state, frame, p.team === 'hk' ? 1 : -1);
    c.restore();
  }

  function point(x, y = 0, row = Math.max(0, Math.min(3, Math.round(y / 60)))) {
    return { x, y: groundY(row) + (y - row * 60) * 0.35 };
  }

  function draw(canvas, state, opts = {}) {
    if (!backdrop && (typeof Sprites === 'undefined' || Sprites.ready)) backdrop = background();
    const c = canvas.getContext('2d');
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, W, H);
    c.save();
    if (state) {
      const shake = WarArt.shake(state);
      c.translate(shake.x, shake.y);
    }
    if (backdrop) c.drawImage(backdrop, 0, 0);
    else { c.fillStyle = '#101d28'; c.fillRect(0, 0, W, H); }

    const time = state?.time || performance.now() / 1000;
    // Ambient pixel rain streaks (purely visual)
    c.globalAlpha = 0.16;
    for (let i = 0; i < 32; i++) {
      const rx = (i * 173 + time * 34) % W, ry = (i * 97 + time * 180) % H;
      line(c, rx, ry, rx - 4, ry + 11, '#a3bbbd', 1);
    }
    c.globalAlpha = 1;

    if (!state) { c.restore(); return; }

    state.players.slice().sort((a, b) => a.row - b.row).forEach(p => {
      p.sites.forEach(s => site(c, p, s, time));
      resources(c, p);
      base(c, p, time);
      p.workers.forEach(w => worker(c, p, w, time));
    });

    if (opts.placing && state.players[opts.seat]) {
      const p = state.players[opts.seat];
      for (const slot of Econ.availableSlots(opts.placing)) {
        if (p.sites.some(s => s.slot === slot)) continue;
        const sx = Econ.slotX(p, slot), sy = groundY(p.row) + Econ.slotOffsetY(slot);
        rect(c, sx - 20, sy - 34, 40, 34, '#83bba544');
        c.strokeStyle = '#b4e4c2';
        c.lineWidth = 2;
        c.strokeRect(sx - 20, sy - 34, 40, 34);
        text(c, slot < 6 ? String(slot + 1) : '槽' + (slot - 5), sx - 6, sy - 12, '#d6f5d8', 12);
      }
    }

    for (const dead of state.corpses) {
      const pt = point(dead.x, dead.y, dead.row);
      const frame = Math.min(5, Math.floor((2 - (dead.until - time)) * 4));
      Pixel.draw(c, dead.civId, dead.unitId, pt.x, pt.y, unitSize(CIVS[dead.civId].units[dead.unitId]), 'death', frame, dead.team === 'hk' ? 1 : -1, 0.55);
    }

    for (const u of [...state.units].sort((a, b) => point(a.x, a.y, a.row).y - point(b.x, b.y, b.row).y)) {
      if (u.beast) continue;
      const pt = point(u.x, u.y, u.row);
      let jump = 0;
      if (u.jumpUntil > time) jump = Math.sin((time - u.jumpStart) / u.jumpDur * Math.PI) * 40;
      const attacking = time - u.atkFxTime < 0.40;
      const anim = attacking ? 'attack' : u.moving ? 'walk' : 'idle';
      const frame = attacking
        ? Math.min(5, Math.floor((time - u.atkFxTime) * 15))
        : Math.floor(time * (anim === 'walk' ? 11 : 3) + u.id) % 8;
      const size = unitSize(u.def) * (u.sizeMul || 1);

      c.fillStyle = '#09151f80';
      c.beginPath();
      c.ellipse(pt.x, pt.y + 3, size * 0.24, 4, 0, 0, Math.PI * 2);
      c.fill();

      const commander = state.players[u.seat];
      if ((commander.geneUntil || 0) > time || (commander.rebootUntil || 0) > time) {
        c.strokeStyle = commander.civId === 'zom_asym' ? '#c8d787' : '#7ed7e1';
        c.lineWidth = 2;
        c.beginPath();
        c.ellipse(pt.x, pt.y - size * 0.42, size * 0.42, size * 0.5, 0, 0, Math.PI * 2);
        c.stroke();
      }
      if ((commander.wallUntil || 0) > time && (u.def.range || 24) < 70) {
        rect(c, pt.x + u.dir * 26 - 3, pt.y - 46, 7, 34, '#a4c2ba');
        rect(c, pt.x + u.dir * 26 - 1, pt.y - 42, 3, 26, '#456b75');
      }
      if ((commander.overclockUntil || 0) > time && u.def.machine) {
        for (let i = 0; i < 3; i++) {
          const xx = pt.x + (i - 1) * 18, yy = pt.y - size * 0.45 + Math.sin(time * 13 + i) * 11;
          line(c, xx - 4, yy - 5, xx + 2, yy, '#f1a779', 2);
          line(c, xx + 2, yy, xx - 3, yy + 7, '#e57879', 2);
        }
      }
      if ((commander.hospitalUntil || 0) > time) {
        const yy = pt.y - size * 0.72 - 10 - Math.sin(time * 3 + u.id) * 6;
        rect(c, pt.x - 6, yy, 12, 3, '#bddfc0');
        rect(c, pt.x - 1, yy - 4, 3, 11, '#bddfc0');
      }

      Pixel.draw(c, u.civId, u.unitId, pt.x, pt.y - jump, size, anim, frame, u.dir);

      const sp = Pixel.sprite(u.civId, u.unitId, anim, frame);
      const markerY = pt.y - jump - (sp.artHeight ? size * sp.artHeight / 80 : size * 0.75) - 10;
      if (u.hp < u.hpMax) {
        rect(c, pt.x - 18, markerY, 36, 4, '#0c1821');
        rect(c, pt.x - 17, markerY + 1, 34 * Math.max(0, u.hp / u.hpMax), 2, u.team === 'hk' ? '#7fd1b8' : '#d8827d');
      }
      if (u.charmedBy) text(c, '◇', pt.x - 5, markerY - 4, '#e6c88a', 12);
      if (u.warBleed?.until > time) {
        for (let i = 0; i < 4; i++) {
          const yy = pt.y - 48 + ((time * 36 + i * 11) % 42);
          line(c, pt.x - 14 + i * 8, yy, pt.x - 14 + i * 8, yy + 8, '#ed8493', 2);
        }
      }
      if (u.poison?.until > time) {
        for (let i = 0; i < 3; i++) rect(c, pt.x - 9 + i * 9, pt.y - 20 - Math.sin(time * 4 + i) * 8, 3, 4, '#b2c78a');
      }
      if ((u.stunnedUntil || 0) > time) {
        rect(c, pt.x - 11, markerY - 5, 6, 3, '#a6cdd1');
        rect(c, pt.x + 6, markerY - 8, 6, 3, '#a6cdd1');
      }
      if (state.effects.some(e => e.kind === 'buff_army' && e.team === u.team)) {
        rect(c, pt.x - 18, pt.y + 4, 36, 2, '#d3bb85');
      }
    }

    WarArt.draw(c, state);

    for (const pr of state.projectiles) {
      const k = Math.min(1, pr.t / pr.dur);
      const fr = pr.fromRow ?? state.players[pr.seat]?.row ?? 0, tr = pr.toRow ?? fr;
      const from = { x: pr.x_from, y: groundY(fr) + (pr.y_from - fr * 60) };
      const to = { x: pr.x_to, y: groundY(tr) + (pr.y_to - tr * 60) };
      const x = from.x + (to.x - from.x) * k;
      let y = from.y + (to.y - from.y) * k;
      if (/lob|molotov|barrage/.test(pr.kind)) {
        y -= Math.sin(k * Math.PI) * 75;
        Sprites.draw(c, 'fx/fire_' + (Math.floor(time * 12) % 3), x, y, 22, 16, { anchor: 'center', flipX: to.x < from.x });
      } else {
        const col = pr.team === 'hk' ? '#f0cf8b' : '#b7e08a';
        line(c, x, y, x - (to.x - from.x) * 0.03, y - (to.y - from.y) * 0.03, col, 3);
        rect(c, x - 2, y - 2, 5, 5, '#ffffff');
      }
    }

    for (const e of state.effects) {
      if (e.x == null || e.kind.startsWith('war_') || e.kind === 'base_burst') continue;
      const pt = point(e.x, e.y), life = e.life || 0.5, k = Math.min(1, life / (e.initLife || 0.6));
      c.save();
      c.globalAlpha = Math.min(0.95, k + 0.15);
      if (e.kind === 'harvester') {
        Sprites.fitHeight(c, 'fx/bus', pt.x, pt.y + 2, 46, { maxW: 98 });
      } else if (e.kind === 'poison_puddle') {
        rect(c, pt.x - e.r, pt.y - 3, e.r * 2, 8, '#7fa868aa');
        for (let i = 0; i < 5; i++) rect(c, pt.x + (i - 2) * 15, pt.y - 16 - Math.sin(time * 3 + i) * 8, 4, 6, '#b0d98d');
      } else if (e.kind === 'heal') {
        const yy = pt.y - 25 - (1 - k) * 25;
        rect(c, pt.x - 8, yy, 17, 4, '#bed5b0');
        rect(c, pt.x - 2, yy - 6, 5, 17, '#bed5b0');
      } else if (e.kind === 'convert') {
        for (let i = 0; i < 4; i++) {
          const a = time * 5 + i * Math.PI / 2;
          rect(c, pt.x + Math.cos(a) * 17, pt.y - 24 + Math.sin(a) * 14, 5, 5, '#e8ca8a');
        }
      } else {
        const blastIdx = Math.min(2, Math.floor((1 - k) * 3));
        const sz = e.r ? Math.min(96, e.r * 1.1) : 44;
        Sprites.draw(c, 'fx/blast_' + blastIdx, pt.x, pt.y - 10, sz, sz * 0.72, { anchor: 'center' });
      }
      c.restore();
    }

    WarArt.fx(c, state);

    const me = state.players[opts.seat || 0];
    if (me) {
      text(c, me.team === 'hk' ? '后方资源区  /  安全采集' : '感染资源区  /  安全采集', me.team === 'hk' ? 65 : 1495, 552, '#86aeb6', 12);
    }
    text(c, '帝都防线 · IMPERIAL PERIMETER', 748, 566, '#7ea4ad', 12);
    c.restore();
  }

  function menu(canvas) {
    const players = [
      { team: 'hk', civId: 'hk_police', name: '帝国守军', isAI: false },
      { team: 'zom', civId: 'zom_classic', name: '感染者', isAI: true },
    ];
    const s = Sim.createInitialState({ seed: 7, mode: '1v1', players });
    s.players.forEach(p => { p.baseX = p.team === 'hk' ? 210 : 1590; p.workers = []; });
    s.units = [];
    return {
      draw() {
        s.time = performance.now() / 1000;
        draw(canvas, s, { seat: 0 });
        const c = canvas.getContext('2d');
        ['hk_finance', 'hk_university', 'hk_police', 'hk_gang', 'hk_wild', 'zom_classic', 'zom_necro', 'zom_asym'].forEach((id, i) => {
          const uid = Object.keys(CIVS[id].units)[i % 7], x = 620 + i * 68;
          Pixel.draw(c, id, uid, x, 476, 112, i < 5 ? 'walk' : 'attack', Math.floor(s.time * 7 + i) % (i < 5 ? 8 : 6), i < 5 ? 1 : -1);
        });
      },
    };
  }

  function unitSize(def) { return (def.art?.scale || 1) * (def.arch === 'zom_giant' ? 92 : def.machine ? 86 : 74); }
  return { draw, menu, W, H, G, point, groundY, workerPoint, unitSize };
})();
