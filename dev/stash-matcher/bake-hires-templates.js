// Bake renderer/stash/digit-templates-hires.json: 0-9 glyphs as the game draws them on a
// 4K (3840x2160) client. Run:
//   IMG="<path to 4K currency-tab screenshot>" npx electron dev/stash-matcher/bake-hires-templates.js
//
// Why: at 4K the count font is NOT the 1080 font scaled up - it is re-rasterised with its
// own shapes, and shrinking the panel back to reference size (the old path) mangled it
// past matching (8 read 81, 94 read 81, 129 read 12). The hi-res path reads native pixels
// against glyphs cut from a native 4K capture instead. Panel box located by grid-searching
// the tab detector (the JPG defeats the panel finder); truth read off the pixels by eye.
const { app, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const DR = require(path.join(ROOT, 'renderer/stash/digit-reader'));
const TD = require(path.join(ROOT, 'renderer/stash/tab-detect'));
const TT = require(path.join(ROOT, 'renderer/stash/tab-templates.json'));
const MAP = require(path.join(ROOT, 'renderer/stash/currency-tab-map'));

const BOX = { x: 37, y: 239, w: 1248, h: 1300 };
const TRUTH = {
  transmute: '100', 'greater-orb-of-transmutation': '21', alch: '15', vaal: '25',
  'lesser-jewellers-orb': '31', 'greater-jewellers-orb': '4', aug: '104',
  'greater-orb-of-augmentation': '10', 'perfect-orb-of-augmentation': '2', chance: '6',
  divine: '3', artificers: '48', regal: '94', etcher: '53', scrap: '215', whetstone: '108',
  exalted: '129', 'greater-exalted-orb': '1', bauble: '26', gcp: '7', chaos: '8', wisdom: '40',
  'transmutation-shard': '6', 'regal-shard': '4', 'chance-shard': '4',
};
const GEOM = 2;
const PER_DIGIT = 3; // exemplars kept per digit; every extra one costs read time

const ink = (m) => m.data.reduce((a, b) => a + b, 0);
const sameShape = (a, b) => a.w === b.w && a.h === b.h && DR.iou(a.data, b.data) > 0.9;
const toJSON = (m) => ({ w: m.w, h: m.h, data: Array.from(m.data) });

app.whenReady().then(() => {
  const img = nativeImage.createFromPath(process.env.IMG || '');
  const { width: W, height: H } = img.getSize();
  if (!W) { console.error('set IMG to the 4K currency-tab screenshot'); return app.quit(); }
  const V = DR.valueChannelDesatMax(img.toBitmap(), W, H);
  const ps = BOX.h / TT.box.h;
  const P = Object.assign({}, DR.DEFAULTS, { geom: GEOM, stripWidth: Math.round(17 * ps), up: Math.round(12 * ps), dn: Math.round(12 * ps) });

  const acc = {};
  for (const s of MAP.STATIC_SLOTS) {
    const val = TRUTH[s.apiId];
    if (!val) continue;
    const p = TD.scalePos(s.cx, s.cy, TT.box, BOX);
    const cx = Math.round(p.cx), cy = Math.round(p.cy);
    const sub = DR.crop(V, W, H, cx - P.stripWidth, cy - P.up, cx + P.stripWidth, cy + P.dn);
    // first floor that splits the strip into exactly one component per digit
    for (const floor of [122, 135, 110, 150, 95, 165]) {
      const comps = DR.components(DR.binarize(sub, floor), GEOM).sort((a, b) => a.x - b.x);
      if (comps.length !== val.length) continue;
      comps.forEach((c, i) => (acc[val[i]] || (acc[val[i]] = [])).push(c.mask));
      break;
    }
  }

  const sets = [];
  for (const ch of Object.keys(acc).sort()) {
    // a glyph cut short, or fused with art touching it, is not an exemplar: keep only
    // cuts within 1px of the digit's median size
    const med = (k) => acc[ch].map((m) => m[k]).sort((a, b) => a - b)[Math.floor(acc[ch].length / 2)];
    const mw = med('w'), mh = med('h');
    const full = acc[ch].filter((m) => Math.abs(m.w - mw) <= 1 && Math.abs(m.h - mh) <= 1).sort((a, b) => ink(a) - ink(b));
    const picked = [full[Math.floor(full.length / 2)]];
    for (const m of full) {
      if (picked.length >= PER_DIGIT) break;
      if (!picked.some((q) => sameShape(q, m))) picked.push(m);
    }
    picked.forEach((m, i) => { (sets[i] || (sets[i] = {}))[ch] = toJSON(m); });
    console.log(ch, `${acc[ch].length} cut, ${picked.length} kept`, picked.map((m) => `${m.w}x${m.h}`).join(' '));
  }
  const out = {
    source: '3840x2160 currency tab, panel scale 2.145 (dev/stash-matcher/bake-hires-templates.js)',
    geom: GEOM,
    templates: sets[0],
    variants: sets.slice(1).map((t) => ({ templates: t })),
  };
  fs.writeFileSync(path.join(ROOT, 'renderer/stash/digit-templates-hires.json'), JSON.stringify(out));
  console.log('wrote renderer/stash/digit-templates-hires.json');
  app.quit();
});
