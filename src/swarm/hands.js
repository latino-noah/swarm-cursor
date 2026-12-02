// The Creation of Adam (after Michelangelo), as rows of particles.
//
// creation-map.png is a small, heavily blurred density map of both hands
// (480 × 270, 16:9): brightness = how many particles land there. Blurring
// keeps the silhouettes, fingers and the light and shade of knuckles and
// wrists, while the swarm supplies its own texture. Points snap to a fine
// dot-matrix grid so the hands read as rows of light.

import mapUrl from './creation-map.png?url';

const MAP_W = 480;
const MAP_H = 270;
// Fingertips in map coordinates (fractions of the frame).
const ADAM_TIP = [0.452, 0.525];
const GOD_TIP = [0.578, 0.482];
const GAP_CX = (ADAM_TIP[0] + GOD_TIP[0]) / 2;
const HANDS_CY = 0.49; // vertical centre of the hands in the frame
const HANDS_H = 0.68; // their height, as a fraction of the frame

const canvas = document.createElement('canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });

let map = null;

/** Resolves once the density map is decoded. Never rejects. */
export const handsReady = new Promise((resolve) => {
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    map = img;
    resolve(true);
  };
  img.onerror = () => resolve(false);
  img.src = mapUrl;
});

/** Map frame → viewport, and where the fingertips land (viewport px). */
export function handsLayout(W, H) {
  const portrait = W < H;
  // Landscape: the full width, unless that would make the hands too tall.
  // Portrait: zoom in on the gap and let the arms leave the screen.
  const k = portrait ? W / (MAP_W * 0.62) : Math.min(W / MAP_W, (H * 0.6) / (MAP_H * HANDS_H));
  const ox = W / 2 - GAP_CX * MAP_W * k;
  const oy = H * 0.41 - HANDS_CY * MAP_H * k;
  const at = ([fx, fy]) => ({ x: ox + fx * MAP_W * k, y: oy + fy * MAP_H * k });
  const left = at(ADAM_TIP);
  const right = at(GOD_TIP);
  return {
    k,
    ox,
    oy,
    fw: MAP_W * k,
    fh: MAP_H * k,
    s: 7 * k, // about a finger's width
    pitch: Math.max(4, Math.min(9, W / 230)),
    left,
    right,
    spark: { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 },
  };
}

/** Draw the map into the viewport; edge columns stretch outward so arms reach the screen edge. */
function paint(L, W) {
  const { ox, oy, fw, fh } = L;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(map, ox, oy, fw, fh);
  if (ox > 0) ctx.drawImage(map, 0, 0, 1, MAP_H, 0, oy, ox + 1, fh);
  if (ox + fw < W) ctx.drawImage(map, MAP_W - 1, 0, 1, MAP_H, ox + fw - 1, oy, W - ox - fw + 1, fh);
}

/** Sample `count` points (viewport px, [x0,y0,x1,y1,...]) on both hands. */
export function sampleHands(count, W, H) {
  const L = handsLayout(W, H);
  const out = new Float32Array(count * 2);
  if (!map) {
    // Map unavailable: a loose band where the hands would be, rather than nothing.
    for (let i = 0; i < count; i++) {
      out[i * 2] = Math.random() * W;
      out[i * 2 + 1] = L.spark.y + (Math.random() - 0.5) * L.fh * 0.3;
    }
    return { pts: out, layout: L };
  }

  const scale = Math.min(1, 1280 / W);
  const cw = Math.ceil(W * scale);
  const ch = Math.ceil(H * scale);
  canvas.width = cw;
  canvas.height = ch;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, W, H);
  paint(L, W);

  const data = ctx.getImageData(0, 0, cw, ch).data;

  // One dot per grid cell, weighted by the map's brightness at its centre.
  const { pitch } = L;
  const gx = [];
  const gy = [];
  const gw = [];
  let total = 0;
  for (let y = pitch / 2; y < H; y += pitch) {
    for (let x = pitch / 2; x < W; x += pitch) {
      const v = data[(((y * scale) | 0) * cw + ((x * scale) | 0)) * 4] / 255;
      if (v < 0.05) continue;
      gx.push(x);
      gy.push(y);
      gw.push(v);
      total += v;
    }
  }
  if (!total) return { pts: out, layout: L };

  // Hand out particles in proportion to brightness, carrying the remainder so
  // shading stays smooth (bright dots stack several particles, dim ones one).
  const jx = pitch * 0.06;
  const jy = pitch * 0.04;
  const per = count / total;
  let filled = 0;
  let carry = Math.random();
  for (let c = 0; c < gw.length && filled < count; c++) {
    carry += gw[c] * per;
    for (; carry >= 1 && filled < count; carry -= 1, filled++) {
      out[filled * 2] = gx[c] + (Math.random() - 0.5) * 2 * jx;
      out[filled * 2 + 1] = gy[c] + (Math.random() - 0.5) * 2 * jy;
    }
  }
  // Rounding leftovers go to random bright cells.
  for (; filled < count; filled++) {
    let c = (Math.random() * gw.length) | 0;
    for (let t = 0; t < 8 && Math.random() > gw[c]; t++) c = (Math.random() * gw.length) | 0;
    out[filled * 2] = gx[c];
    out[filled * 2 + 1] = gy[c];
  }
  return { pts: out, layout: L };
}
