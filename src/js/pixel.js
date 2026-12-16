/* Terraria-style 2D pixel sprite renderer backed by CC0 / Public Domain pixel art atlases.
   Zero geometric primitive character assembly; all units and workers render from real PNG sprites. */
window.Pixel = (() => {
  const cache = new Map();
  const palette = { ink:'#101b29', shadow:'#1b2838', light:'#d9dfc8', skin:'#c99878', skinHi:'#efc59c', steel:'#708999', edge:'#b8d0ce', red:'#c26365', gold:'#ddb66d', blue:'#408894', white:'#cfdbcd' };
  const rect = (c, x, y, w, h, color) => { c.fillStyle = color; c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  function line(c, x1, y1, x2, y2, color, width = 2) {
    const dx = x2 - x1, dy = y2 - y1, n = Math.max(Math.abs(dx), Math.abs(dy));
    for (let i = 0; i <= n; i++) rect(c, x1 + dx * i / (n || 1), y1 + dy * i / (n || 1), width, width, color);
  }
  function poly(c, pts, color) {
    c.fillStyle = color; c.beginPath();
    pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
    c.closePath(); c.fill();
  }

  // Clear cached canvases once atlases finish decoding so portraits/frames never stay empty.
  if (typeof Sprites !== 'undefined') {
    Sprites.onReady(() => cache.clear());
  }

  function workerTool(unitId) {
    if (unitId.includes('wood')) return 'tool/axe';
    if (unitId.includes('food')) return 'tool/pitchfork';
    if (unitId.includes('build') || unitId.includes('repair')) return 'tool/shovel';
    return 'tool/pickaxe';
  }

  function sprite(civId, unitId, state = 'idle', frame = 0) {
    const ready = typeof Sprites !== 'undefined' && Sprites.ready;
    const key = [civId, unitId, state, frame, ready ? 1 : 0].join('/');
    if (cache.has(key)) return cache.get(key);

    const civ = CIVS[civId];
    const isWorker = unitId.startsWith('__worker');
    const u = isWorker
      ? { arch: 'worker', range: 20, tier: 1, machine: false, art: { theme: civ.theme, tier: 1 } }
      : civ.units[unitId];

    const W = 128, H = 112;
    const anchorX = 64, anchorY = 94;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    canvas.anchorX = anchorX;
    canvas.anchorY = anchorY;
    const c = canvas.getContext('2d');
    c.imageSmoothingEnabled = false;

    const spName = isWorker ? ('worker/' + civId) : (civId + '/' + unitId);
    const sp = typeof Sprites !== 'undefined' ? Sprites.get(spName) : null;

    const giant = u.arch === 'zom_giant' || u.arch === 'melee_tank';
    const baseH = isWorker ? 52 : u.machine ? 54 : giant ? 66 : (u.tier >= 4 ? 64 : u.tier === 3 ? 60 : 56);
    const maxW = u.machine ? 76 : 68;

    // Terraria-style frame kinematics (every animation state has visually distinct frames, zero edge clipping!)
    const walkSin = state === 'walk' ? Math.sin((frame / 8) * Math.PI * 2) : 0;
    const walkBounce = state === 'walk' ? Math.abs(walkSin) * 5 : 0;
    const walkTilt = state === 'walk' ? walkSin * 0.08 : 0;
    const idleBob = state === 'idle' ? Math.round(Math.sin(frame * 0.8) * 1) : 0;
    const atkPhase = state === 'attack' ? Math.sin(Math.min(1, frame / 5) * Math.PI) : 0;
    const atkLunge = state === 'attack' ? (u.range > 60 ? -atkPhase * 5 : atkPhase * 10) : 0;
    const atkTilt = state === 'attack' ? (u.range > 60 ? -atkPhase * 0.08 : atkPhase * 0.16) : 0;
    const workSwing = state === 'work' ? Math.sin((frame / 6) * Math.PI * 2) : 0;

    c.save();
    c.translate(anchorX + Math.round(atkLunge), anchorY - Math.round(walkBounce) + idleBob);

    if (state === 'death') {
      const k = Math.min(1, frame / 4);
      c.translate(0, Math.round(k * 4));
      c.rotate(-k * 1.35);
      c.scale(1, Math.max(0.35, 1 - k * 0.35));
      c.globalAlpha = Math.max(0.18, 1 - frame * 0.14);
    } else {
      c.rotate(walkTilt + atkTilt);
    }

    if (sp && sp.ready) {
      const scale = Math.min(baseH / sp.h, maxW / sp.w);
      const dw = Math.max(12, Math.round(sp.w * scale));
      const dh = Math.max(12, Math.round(sp.h * scale));
      c.drawImage(sp.img, sp.x, sp.y, sp.w, sp.h, Math.round(-dw / 2), -dh, dw, dh);
      canvas.artHeight = Math.min(anchorY - 8, dh + 6);
    } else {
      canvas.artHeight = baseH;
    }

    // Worker tool sprite (real pixel axe / pickaxe / pitchfork / shovel from Kenney Tiny Town!)
    if (isWorker && state !== 'death') {
      const toolName = workerTool(unitId);
      const tx = 14 + Math.round(workSwing * 6);
      const ty = -24 - Math.round(Math.abs(workSwing) * 8);
      Sprites.draw(c, toolName, tx, ty, 22, 22, { anchor: 'center', rotate: workSwing * 0.75 + 0.3 });
    }

    // Attack pixel sprite FX (real pixel fireball / muzzle flash / melee slash glint inside padded bounds)
    if (state === 'attack' && atkPhase > 0.2) {
      if ((u.range || 0) > 60 && !u.support) {
        const fxFrame = 'fx/fire_' + (frame % 3);
        Sprites.draw(c, fxFrame, 28, -Math.round(baseH * 0.52), 20, 14, { anchor: 'center', alpha: 0.9 });
      } else if (!u.support) {
        // Crisp pixel melee strike flash
        c.fillStyle = civ.side === 'hk' ? '#f3dfa2' : '#d2ec9a';
        const sx = 24 + Math.round(atkPhase * 6), sy = -Math.round(baseH * 0.55);
        c.fillRect(sx - 2, sy - 10, 3, 20);
        c.fillRect(sx + 1, sy - 6, 3, 12);
        c.fillRect(sx + 4, sy - 2, 2, 4);
      } else {
        // Support aura sparkle
        c.fillStyle = civ.accent || '#a2f4dd';
        const sy = -Math.round(baseH * 0.7) - Math.round(atkPhase * 6);
        c.fillRect(16, sy - 4, 3, 11);
        c.fillRect(12, sy, 11, 3);
      }
    }

    // Walk dust pixels under feet (strictly inside padded canvas)
    if (state === 'walk' && frame % 2 === 1) {
      c.fillStyle = '#9db5b899';
      c.fillRect(-16 - (frame % 4) * 2, -4, 4, 3);
      c.fillRect(-10 - (frame % 3) * 2, -2, 3, 2);
    }

    c.restore();

    if (ready) cache.set(key, canvas);
    return canvas;
  }

  function draw(c, civId, unitId, x, y, size = 80, state = 'idle', frame = 0, dir = 1, alpha = 1) {
    c.save();
    c.imageSmoothingEnabled = false;
    c.globalAlpha = alpha;
    c.translate(Math.round(x), Math.round(y));
    c.scale(dir, 1);
    const img = sprite(civId, unitId, state, frame);
    const k = size / 80;
    c.drawImage(img, -(img.anchorX ?? 64) * k, -(img.anchorY ?? 94) * k, img.width * k, img.height * k);
    c.restore();
  }

  function portrait(canvas, civId, unitId) {
    if (!canvas) return;
    canvas.width = 96;
    canvas.height = 82;
    const renderPortrait = () => {
      const c = canvas.getContext('2d');
      c.imageSmoothingEnabled = false;
      c.fillStyle = '#14202b';
      c.fillRect(0, 0, 96, 82);
      c.fillStyle = CIVS[civId].color + '40';
      c.fillRect(4, 4, 88, 74);
      // Subtle pixel inner frame
      c.strokeStyle = CIVS[civId].accent + '66';
      c.lineWidth = 2;
      c.strokeRect(5, 5, 86, 72);
      draw(c, civId, unitId, 48, 76, 84, 'idle', 0);
    };
    renderPortrait();
    if (typeof Sprites !== 'undefined' && !Sprites.ready) {
      Sprites.onReady(renderPortrait);
    }
  }

  return { sprite, draw, portrait, rect, line, poly, palette, cache };
})();
