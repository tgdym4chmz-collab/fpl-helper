// Reads the text in a screenshot, in your browser: the picture never leaves your device.
// Uses Tesseract, a free open-source text reader (vendor/tesseract), loaded only when needed.

const BASE = new URL('../vendor/tesseract/', import.meta.url).href;
let ready = null;

function start() {
  ready ??= (async () => {
    const T = (await import(`${BASE}tesseract.esm.min.js`)).default;
    const worker = await T.createWorker('eng', 1, {
      workerPath: `${BASE}worker.min.js`, corePath: `${BASE}tesseract-core-simd-lstm.wasm.js`, langPath: BASE.slice(0, -1),
    });
    await worker.setParameters({ tessedit_pageseg_mode: '11' }); // 11 = scattered bits of text
    return worker;
  })().catch((err) => { ready = null; throw err; });
  return ready;
}

/**
 * Player names are dark text on near-white labels, surrounded by shirts, badges and grass
 * that confuse the reader. So keep only the areas that are mostly near-white, and paint the
 * rest white, then enlarge.
 */
async function prepare(file, labelsOnly) {
  const img = await createImageBitmap(file);
  const W = 920; const H = Math.round((img.height * W) / img.width);
  const c = document.createElement('canvas');
  const scale = Math.min(3, Math.max(2, img.width / W));
  c.width = W * scale; c.height = H * scale;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, c.width, c.height);
  const px = g.getImageData(0, 0, c.width, c.height);
  let keep = () => true;
  if (labelsOnly) {
    // Running totals of near-white pixels on a small copy, to measure any rectangle quickly.
    const s = document.createElement('canvas'); s.width = W; s.height = H;
    const sg = s.getContext('2d', { willReadFrequently: true });
    sg.drawImage(img, 0, 0, W, H);
    const d = sg.getImageData(0, 0, W, H).data;
    const sum = new Uint32Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) {
      let row = 0;
      for (let x = 0; x < W; x++) {
        const k = (y * W + x) * 4;
        row += Math.min(d[k], d[k + 1], d[k + 2]) > 215 ? 1 : 0;
        sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + row;
      }
    }
    const share = (x0, y0, x1, y1) => (sum[y1 * (W + 1) + x1] - sum[y0 * (W + 1) + x1] - sum[y1 * (W + 1) + x0] + sum[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0));
    const good = new Uint8Array(W * H);
    const hw = 30; const hh = 12;
    for (let y = hh; y < H - hh; y++) for (let x = hw; x < W - hw; x++) if (share(x - hw, y - hh, x + hw, y + hh) > 0.42) good[y * W + x] = 1;
    // Stretch each good area out to the edges of its label.
    const wide = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) { let last = -99; for (let x = 0; x < W; x++) { if (good[y * W + x]) last = x; if (x - last < 20) wide[y * W + x] = 1; } last = 9999; for (let x = W - 1; x >= 0; x--) { if (good[y * W + x]) last = x; if (last - x < 20) wide[y * W + x] = 1; } }
    keep = (x, y) => wide[Math.min(H - 1, Math.floor(y / scale)) * W + Math.min(W - 1, Math.floor(x / scale))];
  }
  const o = px.data;
  for (let y = 0, k = 0; y < c.height; y++) for (let x = 0; x < c.width; x++, k += 4) {
    // Names are nearly black. Grass and grey shading become white; dark text stays.
    let v = keep(x, y) ? 0.3 * o[k] + 0.59 * o[k + 1] + 0.11 * o[k + 2] : 255;
    if (labelsOnly) v = Math.max(0, Math.min(255, (v - 45) * 4));
    o[k] = o[k + 1] = o[k + 2] = v;
  }
  g.putImageData(px, 0, 0);
  return c;
}

/**
 * Every word found in the screenshot, with its position, from two readings: one of the name
 * labels alone, and one of the whole picture (in case the labels look different).
 * @returns [{ text, x0, x1, y, h }]
 */
export async function readScreenshot(file) {
  const worker = await start();
  const words = [];
  for (const labelsOnly of [true, false]) {
    const canvas = await prepare(file, labelsOnly);
    const { data } = await worker.recognize(canvas, {}, { blocks: true });
    const k = 1000 / canvas.width; // same scale for both readings
    for (const b of data.blocks || []) for (const p of b.paragraphs) for (const l of p.lines) for (const w of l.words) {
      words.push({ text: w.text, x0: w.bbox.x0 * k, x1: w.bbox.x1 * k, y: ((w.bbox.y0 + w.bbox.y1) / 2) * k, h: (w.bbox.y1 - w.bbox.y0) * k, pass: labelsOnly ? 1 : 2 });
    }
  }
  return words;
}
