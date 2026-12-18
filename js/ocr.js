// On-device receipt reading with Tesseract (bundled in /vendor, no internet or account needed).
let workerP = null;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (window.Tesseract) return resolve();
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('Could not load the receipt reader.'));
    document.head.appendChild(s);
  });
}

async function getWorker(onProgress) {
  if (!workerP) {
    workerP = (async () => {
      await loadScript('vendor/tesseract.min.js');
      const base = new URL('vendor/', location.href).href;
      return window.Tesseract.createWorker('eng', 1, {
        workerPath: base + 'worker.min.js',
        corePath: base + 'core',
        langPath: base + 'lang',
        gzip: true,
        workerBlobURL: false,
        logger: (m) => onProgress && onProgress(m),
      });
    })().catch((e) => { workerP = null; throw e; });
  }
  return workerP;
}

// Shrink, greyscale and boost contrast so phone photos read better.
async function prepare(file, scaleBoost = 1) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = url; });
    const maxW = 1700;
    const scale = Math.min(1, maxW / img.naturalWidth) * scaleBoost;
    const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h);
    const p = d.data;
    let min = 255, max = 0;
    const g = new Uint8ClampedArray(w * h);
    for (let i = 0, j = 0; i < p.length; i += 4, j++) {
      const v = (p[i] * 0.299 + p[i + 1] * 0.587 + p[i + 2] * 0.114) | 0;
      g[j] = v; if (v < min) min = v; if (v > max) max = v;
    }
    let mean = 0; for (let j = 0; j < g.length; j++) mean += g[j]; mean /= g.length;
    const invert = mean < 110; // dark-mode screenshots: light text on dark background
    if (invert) { for (let j = 0; j < g.length; j++) g[j] = 255 - g[j]; const t = min; min = 255 - max; max = 255 - t; }
    const range = Math.max(1, max - min);
    for (let i = 0, j = 0; i < p.length; i += 4, j++) {
      let v = ((g[j] - min) * 255) / range;
      v = v < 110 ? v * 0.6 : Math.min(255, v * 1.15);
      p[i] = p[i + 1] = p[i + 2] = v;
    }
    ctx.putImageData(d, 0, 0);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function readReceipt(file, onProgress) {
  onProgress && onProgress({ status: 'preparing photo', progress: 0 });
  const canvas = await prepare(file);
  const worker = await getWorker(onProgress);
  // Read the receipt as one block of lines so prices on the right stay on the same line as their item.
  await worker.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
  const { data } = await worker.recognize(canvas);
  let text = data.text;
  // Screenshots often show the amount in very large type, which the reader can skip.
  // If no amount was found, read a half-size copy again as scattered text and add anything new.
  if (!/\$\s?\d|\d\.\d{2}\b/.test(text)) {
    onProgress && onProgress({ status: 'looking for the amount', progress: 0.5 });
    const small = await prepare(file, 0.5);
    await worker.setParameters({ tessedit_pageseg_mode: '11' });
    const second = (await worker.recognize(small)).data.text;
    await worker.setParameters({ tessedit_pageseg_mode: '6' });
    const seen = new Set(text.split('\n').map((l) => l.trim()));
    text += '\n' + second.split('\n').filter((l) => l.trim() && !seen.has(l.trim())).join('\n');
  }
  return text;
}
