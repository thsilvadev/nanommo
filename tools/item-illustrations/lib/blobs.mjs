// Pixel helpers for the illustration importer: magenta keying, connected regions, cell assignment.

const KEY = [255, 0, 255];
const keyDistance = (r, g, b) => Math.hypot(KEY[0] - r, KEY[1] - g, KEY[2] - b);

// Clears every pixel within `tolerance` of #ff00ff, then de-fringes the 1 px edge left next to
// the cleared area: edge pixels still close to the key (2× tolerance) are cleared too, and the
// magenta spill (R and B above G by the same amount) is taken out of the final edge. Mutates `rgba`.
export function keyOutMagenta(rgba, w, h, tolerance = 60) {
  const n = w * h;
  const keyed = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (rgba[o + 3] === 0 || keyDistance(rgba[o], rgba[o + 1], rgba[o + 2]) <= tolerance) {
      rgba[o + 3] = 0;
      keyed[i] = 1;
    }
  }
  // Drop shadows drawn as a darker key (R ≈ B, G ≈ 0) and touching the keyed area go too.
  const darkKey = (o) => rgba[o + 1] < 40 && Math.abs(rgba[o] - rgba[o + 2]) < 30 && Math.min(rgba[o], rgba[o + 2]) > 60;
  const queue = [];
  for (let i = 0; i < n; i++) if (keyed[i]) queue.push(i);
  while (queue.length > 0) {
    const i = queue.pop();
    const x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
      if (j < 0 || j >= n || keyed[j] || !darkKey(j * 4)) continue;
      keyed[j] = 1;
      rgba[j * 4 + 3] = 0;
      queue.push(j);
    }
  }
  // Anti-aliased rims are often 2-3 px wide: peel near-key edge pixels for up to 3 passes,
  // then take the spill out of whatever edge remains.
  const edgeOf = (x, y, i) => (x > 0 && keyed[i - 1]) || (x < w - 1 && keyed[i + 1])
    || (y > 0 && keyed[i - w]) || (y < h - 1 && keyed[i + w]);
  for (let pass = 0; pass < 3; pass++) {
    const peel = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (keyed[i] || !edgeOf(x, y, i)) continue;
        const o = i * 4;
        if (keyDistance(rgba[o], rgba[o + 1], rgba[o + 2]) <= tolerance * 2) peel.push(i);
      }
    }
    for (const i of peel) { keyed[i] = 1; rgba[i * 4 + 3] = 0; }
    if (peel.length === 0) break;
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (keyed[i] || !edgeOf(x, y, i)) continue;
      const o = i * 4;
      const spill = Math.min(rgba[o], rgba[o + 2]) - rgba[o + 1];
      if (spill > 0) {
        rgba[o] -= spill;
        rgba[o + 2] -= spill;
      }
    }
  }
  return rgba;
}

function borderSamples(w, h, step = 4) {
  const out = [];
  for (let x = 0; x < w; x += step) out.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y += step) out.push(y * w, y * w + w - 1);
  return out;
}

// True when most of the sheet border is opaque magenta (a drawing touching a corner or edge
// does not stop the keying).
export function looksKeyed(rgba, w, h, tolerance = 60) {
  const samples = borderSamples(w, h);
  const hits = samples.filter((i) => rgba[i * 4 + 3] > 200 && keyDistance(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]) <= tolerance).length;
  return hits >= samples.length * 0.5;
}

// True when the border is mostly opaque after keying: the background was neither transparent
// nor the magenta key (white, grey, paper…), so the whole sheet would read as one drawing.
export function hasOpaqueBackground(rgba, w, h) {
  const samples = borderSamples(w, h);
  return samples.filter((i) => rgba[i * 4 + 3] > 200).length >= samples.length * 0.5;
}

// 8-connected regions of alpha > threshold. Returns blobs with bbox, pixel centroid and area;
// `blobs.labels` (Int32Array, 0 = none) maps each pixel to its blob's `label`.
export function findBlobs(alpha, w, h, minArea = 400, threshold = 16) {
  const labels = new Int32Array(w * h);
  const stack = new Int32Array(w * h);
  const blobs = [];
  let next = 1;
  for (let start = 0; start < w * h; start++) {
    if (labels[start] !== 0 || alpha[start] <= threshold) continue;
    const label = next++;
    let top = 0;
    stack[top++] = start;
    labels[start] = label;
    let minX = w, minY = h, maxX = -1, maxY = -1, sx = 0, sy = 0, area = 0;
    while (top > 0) {
      const i = stack[--top];
      const x = i % w, y = (i - x) / w;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      sx += x; sy += y; area++;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          const j = ny * w + nx;
          if (labels[j] === 0 && alpha[j] > threshold) {
            labels[j] = label;
            stack[top++] = j;
          }
        }
      }
    }
    if (area >= minArea) blobs.push({ label, minX, minY, maxX, maxY, cx: sx / area, cy: sy / area, area });
  }
  Object.defineProperty(blobs, 'labels', { value: labels, enumerable: false });
  return blobs;
}

// Each blob goes to the cell whose centre is nearest to the blob's centroid (on a regular grid
// that is the cell containing the centroid). Blobs in the same cell are merged into one bbox.
// `cellPx` is a number for square cells or { w, h } for sheets that are not square.
export function assignToCells(blobs, grid = 4, cellPx = 512) {
  const cellW = typeof cellPx === 'number' ? cellPx : cellPx.w;
  const cellH = typeof cellPx === 'number' ? cellPx : cellPx.h;
  const cells = new Map();
  for (const blob of blobs) {
    const col = Math.min(grid - 1, Math.max(0, Math.floor(blob.cx / cellW)));
    const row = Math.min(grid - 1, Math.max(0, Math.floor(blob.cy / cellH)));
    const index = row * grid + col;
    const cur = cells.get(index);
    if (!cur) {
      cells.set(index, { minX: blob.minX, minY: blob.minY, maxX: blob.maxX, maxY: blob.maxY, area: blob.area, labels: [blob.label], blobs: 1 });
    } else {
      cur.minX = Math.min(cur.minX, blob.minX);
      cur.minY = Math.min(cur.minY, blob.minY);
      cur.maxX = Math.max(cur.maxX, blob.maxX);
      cur.maxY = Math.max(cur.maxY, blob.maxY);
      cur.area += blob.area;
      cur.labels.push(blob.label);
      cur.blobs++;
    }
  }
  return cells;
}

// Some generators fake transparency with a faint veil: most of the "empty" sheet sits at alpha
// 1-127 (stray colour, a white band), while the drawings are near-opaque. The veil links every
// drawing into one blob. A sheet is hazy when over 15% of its pixels are semi-transparent.
export const HAZE_LO = 104, HAZE_HI = 216;
export function looksHazy(rgba, w, h) {
  let semi = 0;
  for (let i = 0; i < w * h; i++) {
    const a = rgba[i * 4 + 3];
    if (a > 0 && a < 128) semi++;
  }
  return semi / (w * h) > 0.15;
}
// Remaps alpha [HAZE_LO, HAZE_HI] to [0, 255]: the veil goes, drawings keep a soft edge.
export function clearHaze(rgba, w, h) {
  const span = HAZE_HI - HAZE_LO;
  for (let i = 0; i < w * h; i++) {
    const k = i * 4 + 3;
    const a = rgba[k];
    rgba[k] = a <= HAZE_LO ? 0 : a >= HAZE_HI ? 255 : Math.round(((a - HAZE_LO) * 255) / span);
  }
}
