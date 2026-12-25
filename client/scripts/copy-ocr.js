// Copies the passport reader's files into public/ocr, so the app never loads them from another site.
import { copyFile, mkdir } from 'node:fs/promises';

const from = (p) => new URL(`../node_modules/${p}`, import.meta.url);
const to = (p) => new URL(`../public/ocr/${p}`, import.meta.url);
await mkdir(to(''), { recursive: true });
await copyFile(from('tesseract.js/dist/worker.min.js'), to('worker.min.js'));
await copyFile(from('tesseract.js-core/tesseract-core-lstm.wasm.js'), to('core.wasm.js'));
await copyFile(new URL('../ocr-model/mrz.traineddata', import.meta.url), to('mrz.traineddata'));
