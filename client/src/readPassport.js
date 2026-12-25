import { parsePassport } from './mrz.js';

// The lines sit at the bottom, so crop there and scale to a size the reader likes.
async function cropBottom(file) {
  const image = await createImageBitmap(file);
  const top = Math.round(image.height * 0.68);
  const scale = Math.min(3, 1800 / image.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round((image.height - top) * scale);
  const ctx = canvas.getContext('2d');
  ctx.filter = 'grayscale(1) contrast(1.4)';
  ctx.drawImage(image, 0, top, image.width, image.height - top, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas;
}

// Runs fully in the browser. The photo isn't sent to any outside service.
export async function readPassport(file) {
  const { createWorker } = await import('tesseract.js');
  const base = `${window.location.origin}/ocr`;
  const worker = await createWorker('mrz', 1, {
    workerPath: `${base}/worker.min.js`, corePath: `${base}/core.wasm.js`, langPath: base, workerBlobURL: false, gzip: false,
  });
  try {
    await worker.setParameters({ tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<', tessedit_pageseg_mode: '6' });
    const { data } = await worker.recognize(await cropBottom(file));
    return parsePassport(data.text);
  } finally {
    await worker.terminate();
  }
}
