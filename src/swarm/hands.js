// The Creation of Adam (Michelangelo, c. 1512), as rows of particles.
//
// Both hands are silhouettes drawn in a 2000 × 1293 design frame: Adam on the
// left (a broad arm, a limp hand, fingers hanging, only the index reaching)
// and God on the right (an arm coming in level from the edge, the index
// pointing straight, the other fingers curled underneath). They are painted
// on an offscreen canvas, every pixel gets a weight (bright on the lit top and
// edges, sparse inside) and the sampled points snap to a dot-matrix grid.

const canvas = document.createElement('canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });

const FRAME_W = 2000;
const HANDS_CY = 645; // vertical centre of the composition in the frame
const SHIFT_X = 57; // centres the gap between the fingertips

const ADAM = [
  // arm and back of the hand: the wide dome
  [[0, 485], [105, 443], [195, 402], [335, 402], [435, 423], [545, 443], [600, 480], [640, 515], [715, 530], [745, 565], [760, 600], [740, 640], [600, 650], [520, 640], [430, 625], [330, 620], [230, 612], [0, 640]],
  // forearm falling away to the lower left
  [[0, 600], [235, 600], [215, 625], [60, 770], [0, 792]],
  // palm, sloping down to the fingers
  [[310, 605], [625, 605], [618, 735], [530, 745], [475, 722], [395, 680], [340, 660]],
  // middle and ring finger, hanging
  [[528, 690], [618, 690], [614, 745], [602, 764], [538, 766], [528, 742]],
  // little finger side, hanging
  [[632, 600], [738, 600], [742, 700], [738, 746], [676, 748], [652, 702]],
  // index finger, the only one reaching
  [[722, 548], [762, 578], [792, 614], [808, 648], [820, 680], [818, 702], [786, 702], [770, 672], [754, 645], [728, 632]],
];

const GOD = [
  // sleeve and arm, coming in level from the right edge
  [[2000, 440], [1900, 440], [1830, 462], [1750, 485], [1675, 505], [1520, 525], [1405, 545], [1240, 565], [1200, 582], [1250, 690], [1640, 695], [1880, 695], [2000, 725]],
  // index finger, pointing straight at Adam
  [[1245, 566], [1160, 575], [1140, 590], [1096, 610], [1072, 630], [1080, 660], [1130, 660], [1240, 656], [1300, 650]],
  // back of the hand
  [[1200, 600], [1600, 600], [1632, 700], [1602, 722], [1566, 760], [1530, 786], [1230, 786], [1214, 760], [1230, 740], [1260, 716], [1285, 696]],
  // middle and ring finger, curled under
  [[1248, 776], [1370, 776], [1366, 830], [1356, 870], [1356, 892], [1258, 892], [1248, 860]],
  // thumb, tucked under
  [[1394, 784], [1462, 784], [1448, 840], [1432, 880], [1422, 892], [1394, 892]],
];

const ADAM_TIP = [818, 690];
const GOD_TIP = [1074, 636];

/** Frame → viewport mapping, and where the fingertips land (viewport px). */
export function handsLayout(W, H) {
  const portrait = W < H;
  // Landscape: the whole composition fits. Portrait: zoom in and let the arms leave the screen.
  const k = portrait ? W / 1150 : Math.min(W / FRAME_W, (H * 0.52) / 490);
  const ox = W / 2 - (FRAME_W / 2) * k + SHIFT_X * k;
  const oy = H * 0.41 - HANDS_CY * k;
  const map = ([x, y]) => [ox + x * k, oy + y * k];
  const [lx, ly] = map(ADAM_TIP);
  const [rx, ry] = map(GOD_TIP);
  return {
    k,
    ox,
    oy,
    s: 40 * k, // a finger's width, as a unit for effects
    pitch: Math.max(5, 21 * k),
    left: { x: lx, y: ly },
    right: { x: rx, y: ry },
    spark: { x: (lx + rx) / 2, y: (ly + ry) / 2 },
  };
}

// Points on the frame's side edges continue off-screen, so arms never stop short.
const bleed = (x) => (x <= 0 ? -1200 : x >= FRAME_W ? FRAME_W + 1200 : x);

function paint(shapes, L) {
  ctx.fillStyle = '#fff';
  for (const poly of shapes) {
    ctx.beginPath();
    poly.forEach(([fx, y], i) => {
      const x = bleed(fx);
      const px = L.ox + x * L.k;
      const py = L.oy + y * L.k;
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    });
    ctx.closePath();
    ctx.fill();
  }
}

/** Sample `count` points (viewport px, [x0,y0,x1,y1,...]) on both hands. */
export function sampleHands(count, W, H) {
  const L = handsLayout(W, H);
  const scale = Math.min(1, 1280 / W);
  const cw = Math.ceil(W * scale);
  const ch = Math.ceil(H * scale);
  canvas.width = cw;
  canvas.height = ch;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, W, H);
  paint(ADAM, L);
  paint(GOD, L);

  const data = ctx.getImageData(0, 0, cw, ch).data;
  const solid = (x, y) => x >= 0 && y >= 0 && x < cw && y < ch && data[(y * cw + x) * 4 + 3] > 127;

  // Weight per pixel: the lit top and the outline bright, the interior sparse.
  const e = Math.max(2, Math.round(L.pitch * scale * 0.9));
  const cells = [];
  const weights = [];
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      if (!solid(x, y)) continue;
      const top = !solid(x, y - e);
      const edge = top || !solid(x, y + e) || !solid(x - e, y) || !solid(x + e, y);
      const nearTop = !solid(x, y - e * 3);
      cells.push(y * cw + x);
      weights.push(top ? 1 : edge ? 0.8 : nearTop ? 0.5 : 0.14);
    }
  }

  const out = new Float32Array(count * 2);
  if (!cells.length) return { pts: out, layout: L };

  // Dot-matrix grid anchored to the frame, so rows line up with the drawing.
  const { pitch, ox, oy } = L;
  const jx = pitch * 0.07;
  const jy = pitch * 0.05;
  let filled = 0;
  let guard = count * 80;
  while (filled < count) {
    const r = (Math.random() * cells.length) | 0;
    if (guard-- > 0 && Math.random() > weights[r]) continue;
    const idx = cells[r];
    const px = ((idx % cw) + Math.random()) / scale;
    const py = (((idx / cw) | 0) + Math.random()) / scale;
    out[filled * 2] = ox + Math.round((px - ox) / pitch) * pitch + (Math.random() - 0.5) * 2 * jx;
    out[filled * 2 + 1] = oy + Math.round((py - oy) / pitch) * pitch + (Math.random() - 0.5) * 2 * jy;
    filled++;
  }
  return { pts: out, layout: L };
}

/** Exported for previews and tests. */
export const CREATION = { ADAM, GOD, FRAME_W };
