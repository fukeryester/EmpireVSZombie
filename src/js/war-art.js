/* Large CC0 / Public Domain pixel sprite renderer for all six shared war beasts and cinematic combat FX. */
window.WarArt = (() => {
  const { rect: R, line: L } = Pixel;
  const FONT = '"FusionPixel", "Microsoft YaHei", monospace';
  const ink = '#0d1824', edge = '#c9dfd5', cyan = '#73eee4', gold = '#e9c37a';

  const ellipse = (c, x, y, rx, ry, col) => {
    c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill();
  };
  function glow(c, x, y, r, color) {
    const g = c.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, color); g.addColorStop(1, color.slice(0, 7) + '00');
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function text(c, label, x, y, size = 16, color = edge) {
    c.font = `${size}px ${FONT}`;
    c.textAlign = 'center';
    c.fillStyle = '#09121a';
    c.fillText(label, Math.round(x) + 1, Math.round(y) + 1);
    c.fillStyle = color;
    c.fillText(label, Math.round(x), Math.round(y));
    c.textAlign = 'left';
  }
  function ring(c, x, y, r, col, width = 2) {
    c.strokeStyle = col; c.lineWidth = width; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke();
  }

  function ship(c, u, t) {
    const bob = Math.sin(t * 1.4) * 6;
    c.save();
    c.translate(u.x, Renderer.groundY(u.row) - 210 + bob);
    glow(c, 0, 0, 220, '#5fc7d438');
    // Real pixel Zeppelin sprite (facing right by default; flipX when dir < 0)
    Sprites.draw(c, 'war/zeppelin', 0, 0, 340, 142, { anchor: 'center', flipX: u.dir < 0 });
    // Animated engine flame behind tail
    Sprites.draw(c, 'fx/fire_' + (Math.floor(t * 12) % 3), -u.dir * 165, 2, 42, 26, { anchor: 'center', flipX: u.dir > 0 });
    text(c, 'IMPERIAL • AERIAL COMMAND', 0, -76, 11, '#d9f4eb');
    c.restore();
  }

  function train(c, u, t) {
    const y = Renderer.groundY(u.row), parts = War.trainParts(u);
    const left = 440, right = 1360;
    for (let x = left; x < right; x += 25) R(c, x, y + 5, 4, 12, '#5d737a');
    L(c, left, y + 7, right, y + 7, '#a8b8af', 2);
    L(c, left, y + 14, right, y + 14, '#829994', 2);

    for (const [i, part] of parts.entries()) {
      const lead = (u.dir > 0 && i === parts.length - 1) || (u.dir < 0 && i === 0);
      c.save();
      c.translate(part.x, y);
      glow(c, 0, -25, 60, '#6acbcd1c');
      // Real side-view pixel armored locomotive / railcar sprite
      if (lead) {
        Sprites.fitHeight(c, 'war/train_engine', 0, 4, 60, { maxW: 96, flipX: u.dir < 0 });
      } else {
        Sprites.fitHeight(c, 'war/train_car', 0, 4, 62, { maxW: 80, flipX: u.dir < 0 });
      }
      // Roof-mounted pixel turret
      const recoil = t - (u.parts.find(p => p.id === part.id).lastShot ?? -999) < 0.1 ? -u.dir * 3 : 0;
      Sprites.fitHeight(c, 'turret/castle', recoil, -52, 30, { maxW: 36, flipX: u.dir < 0 });
      if (t - (u.parts.find(p => p.id === part.id).lastShot ?? -999) < 0.1) {
        Sprites.draw(c, 'fx/fire_0', u.dir * 26, -68, 24, 16, { anchor: 'center', flipX: u.dir < 0 });
      }
      R(c, -31, -94, 62, 6, ink);
      R(c, -30, -93, 60 * part.hp / part.maxHp, 4, cyan);
      text(c, String(part.id + 1).padStart(2, '0'), 0, -98, 10, gold);
      if (i < parts.length - 1) L(c, 36, -16, 46, -16, '#8da4aa', 4);
      c.restore();
    }
  }

  function mech(c, u, t) {
    const walk = u.moving ? Math.abs(Math.sin(t * 3.5)) * 8 : 0;
    const tilt = u.moving ? Math.sin(t * 3.5) * 0.05 : 0;
    c.save();
    c.translate(u.x, Renderer.groundY(u.row) - walk);
    glow(c, 0, -120, 175, '#70d8e530');
    // Real pixel Iron Golem Juggernaut sprite scaled up as a towering war mech
    Sprites.fitHeight(c, 'war/mech', 0, 4, 248, { maxW: 256, flipX: u.dir < 0, rotate: tilt });
    // Shoulder-mounted siege cannon turret
    Sprites.fitHeight(c, 'turret/bombard', u.dir * 54, -182, 74, { maxW: 84, flipX: u.dir < 0 });
    if (t - u.atkFxTime < 0.15) {
      Sprites.draw(c, 'fx/fire_' + (Math.floor(t * 16) % 3), u.dir * 105, -214, 52, 34, { anchor: 'center', flipX: u.dir < 0 });
    }
    c.restore();
  }

  function portal(c, u, t) {
    c.save();
    c.translate(u.x, Renderer.groundY(u.row));
    glow(c, 0, -115, 210, '#b865e266');
    const idx = Math.floor(t * 5) % 3;
    // Real 3-frame animated DCSS Abyssal Portal sprite!
    Sprites.fitHeight(c, 'war/portal_' + idx, 0, 6, 236, { maxW: 224 });
    text(c, '噩 梦 之 门', 0, -244, 15, '#e8b8f7');
    c.restore();
  }

  function king(c, u, t) {
    const attacking = t - u.atkFxTime < 0.55;
    const f = Math.floor(t * (attacking ? 10 : 6)) % 4;
    const key = attacking ? ('war/king_atk_' + f) : ('war/king_walk_' + f);
    const bob = u.moving ? Math.abs(Math.sin(t * 4)) * 5 : 0;
    c.save();
    c.translate(u.x, Renderer.groundY(u.row) - bob);
    glow(c, 0, -135, 185, '#b5c76c38');
    // Real animated Foozle Lucifer Skeleton King sprite!
    Sprites.fitHeight(c, key, 0, 6, 250, { maxW: 270, flipX: u.dir < 0 });
    c.restore();
  }

  function cyst(c, u, t) {
    c.save();
    c.translate(u.x, Renderer.groundY(u.row));
    const pulse = 1 + Math.sin(t * 2.5) * 0.035;
    c.scale(pulse, pulse);
    glow(c, 0, -135, 240, '#c5466660');
    // Real 4-frame animated DCSS Crawling Flesh Cage + Starcursed Mass core!
    const f = Math.floor(t * 5) % 4;
    Sprites.fitHeight(c, 'war/cyst_' + f, 0, 6, 252, { maxW: 264 });
    Sprites.fitHeight(c, 'war/cyst_core', 0, -76, 92, { maxW: 92, alpha: 0.85 });
    for (let i = 0; i < u.lives; i++) {
      ellipse(c, -38 + i * 38, -264, 11, 13, '#f2c1a0');
      ellipse(c, -36 + i * 38, -265, 4, 7, '#7b2f4c');
    }
    c.restore();
  }

  function draw(c, s) {
    for (const u of s.units) {
      if (!u.beast || u.hp <= 0) continue;
      const y = Renderer.groundY(u.row);
      ellipse(c, u.x, y + 3, u.beast === 'train' ? War.trainParts(u).length * 38 : 90, 9, '#06121b77');
      ({ zeppelin: ship, train, mech, portal, king, cyst }[u.beast])(c, u, s.time);
      const height = { zeppelin: 300, train: 118, mech: 278, portal: 278, king: 295, cyst: 305 }[u.beast];
      const width = u.beast === 'train' ? 240 : 196;
      const yy = y - height;
      R(c, u.x - width / 2 - 2, yy - 19, width + 4, 9, ink);
      R(c, u.x - width / 2, yy - 17, width * Math.max(0, u.hp / u.hpMax), 5, u.team === 'hk' ? cyan : '#e195ab');
      text(c, u.def.name + (u.beast === 'cyst' ? ' · ' + u.lives + '条生命' : u.beast === 'train' ? ' · ' + War.trainParts(u).length + '节车厢' : ''), u.x, yy - 29, 13, u.team === 'hk' ? '#c6fff0' : '#ffcbdb');
      text(c, Math.ceil(u.hp) + ' / ' + u.hpMax, u.x, yy + 5, 11, edge);
      if (u.speed > 0) {
        text(c, s.time < u.turnUntil ? '制动掉头' : u.patrolDir === (u.team === 'hk' ? 1 : -1) ? '巡航 · 前往敌方阵前' : '巡航 · 返回己方阵前', u.x, yy + 20, 10, gold);
      }
    }
  }

  function shake(s) {
    let n = 0;
    for (const e of s.effects) {
      if (['base_burst', 'war_bloodmoon', 'war_death', 'war_arrival'].includes(e.kind)) {
        const elapsed = e.initLife - e.life;
        if (elapsed < 0.7) n = Math.max(n, (1 - elapsed / 0.7) * (e.kind === 'war_bloodmoon' ? 13 : 8));
      }
    }
    return { x: Math.sin(s.time * 68) * n, y: Math.cos(s.time * 81) * n * 0.6 };
  }

  function fx(c, s) {
    const t = s.time;
    for (const e of s.effects) {
      if (!e.kind.startsWith('war_') && e.kind !== 'base_burst') continue;
      const k = 1 - e.life / e.initLife, y = Renderer.groundY(e.row || 0), x = e.x ?? 900;
      c.save();
      if (['base_burst', 'war_death', 'war_wagon_burst', 'war_impact', 'war_bloodmoon'].includes(e.kind)) {
        const blood = e.kind === 'war_bloodmoon';
        const r = blood ? Math.min(1600, k * 1800) : e.kind === 'war_wagon_burst' ? 95 : e.kind === 'war_impact' ? 120 : 280;
        if (blood) {
          // Real CC0 Gothicvania bloodmoon sky overlay!
          Sprites.draw(c, 'fx/bloodmoon_sky', 0, 0, 1800, 590, { anchor: 'top-left', alpha: Math.max(0, 0.55 - k * 0.55) });
        }
        glow(c, x, y - 45, Math.max(30, r * (0.4 + k)), blood ? '#e8668899' : '#ffd59baa');
        if (k < 0.15) {
          c.globalAlpha = (0.15 - k) * 2.5;
          c.fillStyle = blood ? '#f7a8ba' : '#ffe3b3';
          c.fillRect(0, 0, 1800, 590);
          c.globalAlpha = 1;
        }
        const bIdx = Math.min(2, Math.floor(k * 3));
        const bSize = Math.min(260, r * 0.85);
        Sprites.draw(c, 'fx/blast_' + bIdx, x, y - 36, bSize, bSize * 0.7, { anchor: 'center', alpha: Math.max(0, 1 - k * 0.9) });
        ring(c, x, y - 8, r * (0.15 + k), blood ? '#fa9eae' : '#f5c386', Math.max(1, 7 * (1 - k)));
      } else if (e.kind === 'war_counterattack') {
        const fade = Math.min(1, k * 12, Math.max(0, (1 - k) * 4)), r = e.r * Math.min(1, k * 3);
        c.globalAlpha = fade;
        glow(c, x, y - 30, Math.max(30, r), '#f2cf8055');
        ring(c, x, y - 8, r, gold, Math.max(1, 7 * (1 - k)));
        ring(c, x, y - 8, r * 0.78, '#fff2bd', 2);
        R(c, 520, 92, 760, 54, '#13242de8');
        L(c, 520, 92, 1280, 92, gold, 2);
        text(c, '反攻号角 · 基地周边敌军肃清', 900, 126, 22, '#ffe5a5');
        text(c, '肃清 ' + e.cleared + ' 名敌军', 900, 168, 15, gold);
      } else if (e.kind === 'war_purge') {
        const yy = y - (e.flying ? 220 : 35);
        c.globalAlpha = 1 - k;
        glow(c, x, yy, 45 + k * 60, '#ffe0a2aa');
        L(c, x - 22 - k * 25, yy + 50, x + 22 + k * 25, yy - 65, '#fff2bf', 6 * (1 - k));
        ring(c, x, yy, 15 + k * 60, gold, 3);
      } else if (e.kind === 'war_arrival') {
        const fade = Math.sin(Math.min(1, k) * Math.PI);
        c.globalAlpha = fade * 0.7;
        const g = c.createLinearGradient(x - 190, 0, x + 190, 0);
        g.addColorStop(0, '#83ebed00');
        g.addColorStop(0.5, e.team === 'hk' ? '#c0fff1aa' : '#e79edfaa');
        g.addColorStop(1, '#83ebed00');
        c.fillStyle = g; c.fillRect(x - 190, 0, 380, y);
        ring(c, x, y - 8, 80 + k * 220, e.team === 'hk' ? cyan : '#d69edc', 5);
        c.globalAlpha = fade;
        text(c, '战争巨兽降临', 900, 74, 30, e.team === 'hk' ? cyan : '#f3a6cb');
      } else if (e.kind === 'war_tracer' || e.kind === 'war_bomb' || e.kind === 'war_missile') {
        const sy = y - (e.flying ? 145 : 140);
        const ty = Renderer.groundY(e.toRow ?? e.row ?? 0) + ((e.ty ?? 0) - (e.toRow ?? e.row ?? 0) * 60);
        c.globalAlpha = Math.min(1, e.life / e.initLife * 2);
        if (e.kind === 'war_tracer') {
          L(c, x, sy, e.tx, ty, '#f3d491', 2);
          glow(c, x, sy, 17, '#f6d08f88');
          R(c, e.tx - 4, ty - 4, 8, 8, '#fff0c0');
        } else {
          const xx = x + (e.tx - x) * k, yy = sy + (ty - sy) * k - Math.sin(k * Math.PI) * (e.kind === 'war_missile' ? 170 : 35);
          Sprites.draw(c, 'fx/fire_' + (Math.floor(t * 14) % 3), xx, yy, 28, 18, { anchor: 'center', flipX: e.tx < x });
        }
      } else if (e.kind === 'war_laser') {
        const u = s.units.find(u => u.id === e.unitId);
        if (u && u.hp > 0) {
          const xx = u.x + u.dir * 120, yy = Renderer.groundY(u.row) - 165, tx = u.dir > 0 ? 1800 : 0;
          c.globalAlpha = 0.75 + Math.sin(t * 42) * 0.2;
          L(c, xx, yy, tx, yy, '#378fc69a', 30);
          L(c, xx, yy, tx, yy, '#72e9e9', 12);
          L(c, xx, yy, tx, yy, '#effff2', 4);
          glow(c, xx, yy, 85, '#a0f5f5aa');
        }
      } else if (e.kind === 'war_execution' || e.kind === 'war_execution_hit') {
        const unit = s.units.find(u => u.id === e.unitId);
        const xx = unit?.x ?? x, yy = Renderer.groundY(unit?.row ?? e.row ?? 0) - 55;
        c.globalAlpha = Math.min(1, e.life * 3);
        ring(c, xx, yy, 37 - k * 9, '#ff687d', 3);
        L(c, xx - 52, yy, xx + 52, yy, '#ff9b9e', 2);
        L(c, xx, yy - 55, xx, yy + 55, '#ff9b9e', 2);
        text(c, '末日斩杀', xx, yy - 52, 13, '#ffd4c6');
        if (e.kind === 'war_execution_hit') L(c, xx, 0, xx, yy + 90, '#fa8ca1', 14);
      } else if (e.kind === 'war_skill') {
        text(c, ['枪 林 弹 雨', '集 束 轰 炸 ×20', '激 光 控 图', '末 日 斩 杀'][e.mode], x, 150, 22, '#d8ffef');
      } else if (e.kind === 'war_king_slam' || e.kind === 'war_infection') {
        ring(c, x, y - 20, 30 + k * (e.r || 65), '#c2d885', 5 * (1 - k));
        Sprites.draw(c, 'fx/blast_' + Math.min(2, Math.floor(k * 3)), x, y - 28, 72, 52, { anchor: 'center', alpha: 1 - k });
      } else if (e.kind === 'war_portal_spawn') {
        ring(c, x, y - 100, 30 + k * 70, '#d197ed', 3 * (1 - k));
      }
      c.restore();
    }
  }

  function preview(canvas, kind) {
    canvas.width = 520;
    canvas.height = 380;
    const renderPreview = () => {
      const c = canvas.getContext('2d');
      c.imageSmoothingEnabled = false;
      c.fillStyle = War.DEFS[kind].team === 'hk' ? '#142d3a' : '#2c2038';
      c.fillRect(0, 0, 520, 380);
      c.save();
      c.translate(0, -104);
      const u = {
        x: 260, row: 0, dir: 1, def: War.DEFS[kind], beast: kind,
        hp: War.DEFS[kind].hp, hpMax: War.DEFS[kind].hp, lives: 3, atkFxTime: -999,
        parts: Array.from({ length: 5 }, (_, id) => ({ id, hp: War.DEFS.train.hp / 5, maxHp: War.DEFS.train.hp / 5, lastShot: -999 })),
      };
      ({ zeppelin: ship, train, mech, portal, king, cyst }[kind])(c, u, 1);
      c.restore();
    };
    renderPreview();
    if (typeof Sprites !== 'undefined' && !Sprites.ready) Sprites.onReady(renderPreview);
  }

  return { draw, fx, shake, preview };
})();
