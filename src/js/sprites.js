/* Sprite atlas loader and nearest-neighbor pixel renderer for CC0 / Public Domain pixel art. */
window.Sprites = (() => {
  const images = {};
  const listeners = [];
  let allReady = false;

  function checkReady() {
    const manifest = window.SPRITE_MANIFEST;
    if (!manifest) return false;
    const keys = Object.keys(manifest.sheets);
    allReady = keys.every(k => {
      const img = getImage(k);
      return img && img.complete && img.naturalWidth > 0;
    });
    if (allReady && listeners.length) {
      const cbs = listeners.splice(0);
      cbs.forEach(fn => { try { fn(); } catch {} });
    }
    return allReady;
  }

  function getImage(sheetKey) {
    if (images[sheetKey]) return images[sheetKey];
    const domImg = typeof document !== 'undefined' ? document.getElementById('atlas-' + sheetKey) : null;
    if (domImg) {
      images[sheetKey] = domImg;
      if (!domImg.complete) domImg.addEventListener('load', checkReady, { once: true });
      return domImg;
    }
    const info = window.SPRITE_MANIFEST?.sheets?.[sheetKey];
    if (!info || typeof Image === 'undefined') return null;
    const img = new Image();
    img.src = info.src;
    img.onload = checkReady;
    images[sheetKey] = img;
    return img;
  }

  function get(name) {
    const entry = window.SPRITE_MANIFEST?.sprites?.[name];
    if (!entry) return null;
    const img = getImage(entry.sheet);
    const ready = !!(img && img.complete && img.naturalWidth > 0);
    return { img, x: entry.x, y: entry.y, w: entry.w, h: entry.h, ready };
  }

  function draw(ctx, name, dx, dy, dw, dh, opts = {}) {
    const sp = get(name);
    if (!sp || !sp.ready) return false;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (opts.alpha != null) ctx.globalAlpha *= opts.alpha;
    const w = dw || sp.w;
    const h = dh || sp.h;
    const ax = opts.anchor === 'center' ? w / 2 : opts.anchor === 'top-left' ? 0 : w / 2;
    const ay = opts.anchor === 'center' ? h / 2 : opts.anchor === 'top-left' ? 0 : h;
    ctx.translate(Math.round(dx), Math.round(dy));
    if (opts.rotate) ctx.rotate(opts.rotate);
    if (opts.flipX) ctx.scale(-1, 1);
    ctx.drawImage(sp.img, sp.x, sp.y, sp.w, sp.h, Math.round(-ax), Math.round(-ay), Math.round(w), Math.round(h));
    ctx.restore();
    return true;
  }

  function fitHeight(ctx, name, dx, dy, targetH, opts = {}) {
    const sp = get(name);
    if (!sp || !sp.ready) return false;
    const scale = targetH / sp.h;
    const maxW = opts.maxW || Infinity;
    const finalScale = Math.min(scale, maxW / sp.w);
    return draw(ctx, name, dx, dy, sp.w * finalScale, sp.h * finalScale, opts);
  }

  function onReady(fn) {
    if (checkReady()) { fn(); return; }
    listeners.push(fn);
  }

  if (typeof window !== 'undefined') {
    if (document.readyState === 'complete') checkReady();
    else window.addEventListener('load', checkReady, { once: true });
  }

  return { get, draw, fitHeight, onReady, checkReady, get ready() { return checkReady(); } };
})();
