// Two hands reaching for each other, drawn as particles on a dot-matrix grid.
//
// Each hand is a set of tapered "bones" (arm, palm, fingers) in hand units,
// with the index fingertip at the origin. They are painted on an offscreen
// canvas, then every pixel gets a weight: bright on the silhouette's edge and
// its lit top, dim in the interior. Sampled points snap to a grid of rows and
// columns, so the hands read as rows of dots, like an old LED display.

const canvas = document.createElement('canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });

// [x, y, width] polylines. y points down (canvas space). Fingertip at (0, 0).
// The left hand hangs relaxed: index finger reaching, the rest drooping.
const LEFT = [
  [[-40, -6.4, 3.4], [-20, -4.6, 3.1], [-7.2, -2.5, 2.5]], // arm, off-screen to the left
  [[-7.4, -2.4, 2.6], [-5.2, -1.6, 2.5], [-3.6, -0.9, 1.9]], // back of the hand
  [[-3.9, -1.2, 0.8], [-1.9, -0.55, 0.72], [0, 0, 0.6]], // index, reaching
  [[-3.7, -0.6, 0.78], [-2.2, 0.3, 0.72], [-1.7, 1.45, 0.6]], // middle, drooping
  [[-4.2, -0.2, 0.74], [-3.0, 0.95, 0.68], [-2.7, 2.0, 0.56]], // ring
  [[-4.8, 0.2, 0.66], [-4.0, 1.3, 0.6], [-3.8, 2.15, 0.5]], // little finger
  [[-5.6, -1.1, 0.8], [-4.2, 0.05, 0.7], [-3.1, 0.45, 0.58]], // thumb, resting under
];

// The right hand comes in from higher up with intent: index straight, the rest curled.
const RIGHT = [
  [[40, -9.8, 4.4], [18, -6.2, 4.0], [12, -4.2, 3.8]], // sleeve
  [[12.5, -4.4, 3.0], [7.4, -1.9, 2.5]], // forearm
  [[7.6, -1.8, 2.5], [5.4, -1.0, 2.4], [3.7, -0.5, 1.9]], // back of the hand
  [[3.9, -0.7, 0.8], [1.9, -0.25, 0.72], [0, 0, 0.62]], // index, pointing
  [[3.7, 0.0, 0.8], [2.3, 0.75, 0.72], [2.6, 1.85, 0.6]], // middle, curled
  [[4.4, 0.35, 0.74], [3.4, 1.3, 0.68], [3.7, 2.15, 0.56]], // ring
  [[5.2, 0.6, 0.66], [4.6, 1.45, 0.6], [4.8, 2.2, 0.5]], // little finger
  [[5.9, 0.0, 0.78], [4.3, 1.0, 0.7], [2.9, 1.25, 0.58]], // thumb
];

/** Paint tapered bones as overlapping round-capped strokes. */
function paintHand(bones, ox, oy, s) {
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#fff';
  for (const pts of bones) {
    for (let k = 0; k < pts.length - 1; k++) {
      const [x0, y0, w0] = pts[k];
      const [x1, y1, w1] = pts[k + 1];
      const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 3));
      for (let i = 0; i < steps; i++) {
        const a = i / steps;
        const b = (i + 1) / steps;
        ctx.lineWidth = (w0 + (w1 - w0) * (a + b) * 0.5) * s;
        ctx.beginPath();
        ctx.moveTo(ox + (x0 + (x1 - x0) * a) * s, oy + (y0 + (y1 - y0) * a) * s);
        ctx.lineTo(ox + (x0 + (x1 - x0) * b) * s, oy + (y0 + (y1 - y0) * b) * s);
        ctx.stroke();
      }
    }
  }
}

/** Where the two fingertips sit and how big a hand unit is, in viewport px. */
export function handsLayout(W, H) {
  const portrait = W < H;
  const s = portrait ? W * 0.04 : Math.min(W * 0.034, H * 0.074);
  const gap = Math.max(s * 1.6, W * (portrait ? 0.05 : 0.045));
  const cy = H * (portrait ? 0.42 : 0.44);
  return {
    s,
    left: { x: W / 2 - gap / 2, y: cy - s * 0.35 },
    right: { x: W / 2 + gap / 2, y: cy + s * 0.25 },
    spark: { x: W / 2, y: cy - s * 0.05 },
  };
}

/**
 * Sample `count` points (viewport px, [x0,y0,x1,y1,...]) on both hands.
 * Also returns the grid pitch used, so callers can match it.
 */
export function sampleHands(count, W, H) {
  const L = handsLayout(W, H);
  const scale = Math.min(1, 1280 / W);
  const cw = Math.ceil(W * scale);
  const ch = Math.ceil(H * scale);
  canvas.width = cw;
  canvas.height = ch;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, W, H);
  paintHand(LEFT, L.left.x, L.left.y, L.s);
  paintHand(RIGHT, L.right.x, L.right.y, L.s);

  const data = ctx.getImageData(0, 0, cw, ch).data;
  const solid = (x, y) => x >= 0 && y >= 0 && x < cw && y < ch && data[(y * cw + x) * 4 + 3] > 127;

  // Weight per pixel: edges and lit tops bright, interior sparse.
  const e = Math.max(2, Math.round(L.s * scale * 0.32));
  const cells = [];
  const weights = [];
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      if (!solid(x, y)) continue;
      const top = !solid(x, y - e);
      const edge = top || !solid(x, y + e) || !solid(x - e, y) || !solid(x + e, y);
      const deepTop = !solid(x, y - e * 3);
      cells.push(y * cw + x);
      weights.push(top ? 1 : edge ? 0.75 : deepTop ? 0.42 : 0.16);
    }
  }

  const out = new Float32Array(count * 2);
  if (!cells.length) return { pts: out, pitch: 8 };

  // Dot-matrix grid: rows and columns, a little jitter so dots stay soft.
  const pitch = Math.max(5, L.s * 0.36);
  const jx = pitch * 0.09;
  const jy = pitch * 0.06;
  let filled = 0;
  let guard = count * 80;
  while (filled < count) {
    const r = (Math.random() * cells.length) | 0;
    if (guard-- > 0 && Math.random() > weights[r]) continue;
    const idx = cells[r];
    const px = ((idx % cw) + Math.random()) / scale;
    const py = (((idx / cw) | 0) + Math.random()) / scale;
    out[filled * 2] = Math.round(px / pitch) * pitch + (Math.random() - 0.5) * 2 * jx;
    out[filled * 2 + 1] = Math.round(py / pitch) * pitch + (Math.random() - 0.5) * 2 * jy;
    filled++;
  }
  return { pts: out, pitch, layout: L };
}
