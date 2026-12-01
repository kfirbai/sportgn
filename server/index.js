// Long-lived Node server (local / Docker). On Vercel, api/index.js is used instead.
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { app } from './app.js';
import { storeKind } from './store.js';

const PORT = Number(process.env.PORT) || 3000;
const dist = path.resolve('dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}
app.listen(PORT, () => console.log(`Sports day server on http://localhost:${PORT} (storage: ${storeKind})`));
