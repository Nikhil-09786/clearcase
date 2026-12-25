import { existsSync } from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import multer from 'multer';
import { ZodError } from 'zod';
import { config } from './config.js';
import { HttpError } from './lib/errors.js';
import { requireUser } from './middleware/auth.js';
import { authRouter } from './routes/auth.js';
import { casesRouter } from './routes/cases.js';
import { documentsRouter } from './routes/documents.js';

export const app = express();
if (config.production) app.set('trust proxy', 1);
app.use(helmet({
  contentSecurityPolicy: { directives: {
    scriptSrc: ["'self'", "'wasm-unsafe-eval'"], // the passport reader runs as WebAssembly
    upgradeInsecureRequests: config.production ? [] : null,
  } },
  strictTransportSecurity: config.production,
}));
app.use(express.json({ limit: '20kb' }));
app.use(cookieParser());

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api/auth', authRouter);
app.use('/api', requireUser, casesRouter, documentsRouter);
app.use('/api', () => { throw new HttpError(404, 'Not found.'); });

// In production this server also serves the built React app.
const dist = path.resolve(config.root, '../client/dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get('/{*path}', (req, res) => res.sendFile('index.html', { root: dist }));
}

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof ZodError) return res.status(400).json({ error: err.issues[0].message });
  if (err instanceof multer.MulterError) {
    const tooBig = err.code === 'LIMIT_FILE_SIZE';
    return res.status(tooBig ? 413 : 400).json({ error: tooBig ? 'The file must be 5 MB or smaller.' : 'The upload is not valid.' });
  }
  if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
  console.error(err); // details stay on the server
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});
