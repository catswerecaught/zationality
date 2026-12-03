import app from './app.js';
import express from 'express';
import path from 'node:path';
if (process.argv.includes('--production')) {
  app.use('/zationality', express.static(path.resolve('dist')));
  app.get('/', (_req, res) => { res.redirect('/zationality/'); });
}
const port = Number(process.env.PORT || 3001);
app.listen(port, '127.0.0.1', () => { console.log(`Zationality API ready at http://127.0.0.1:${port}`); });
