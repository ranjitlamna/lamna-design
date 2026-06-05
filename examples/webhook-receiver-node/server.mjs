import http from 'node:http';
import crypto from 'node:crypto';

const SECRET = process.env.LAMNA_WEBHOOK_SECRET || 'replace-me';
const PORT = Number(process.env.PORT || 8787);

http
  .createServer((req, res) => {
    if (req.url !== '/hooks/lamna' || req.method !== 'POST') {
      res.writeHead(404);
      res.end();
      return;
    }
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const sig = req.headers['x-lamna-signature'];
      if (typeof sig !== 'string' || !sig.startsWith('t=')) {
        res.writeHead(400);
        res.end('bad signature header');
        return;
      }
      const [, tPart, vPart] = /t=(\d+),v1=([0-9a-f]+)/i.exec(sig) || [];
      if (!tPart || !vPart) {
        res.writeHead(400);
        res.end('parse sig');
        return;
      }
      const expected = crypto.createHmac('sha256', SECRET).update(`${tPart}.${raw}`).digest('hex');
      if (expected !== vPart) {
        res.writeHead(401);
        res.end('hmac mismatch');
        return;
      }
      // eslint-disable-next-line no-console
      console.log('OK', JSON.parse(raw));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
  })
  .listen(PORT, () => {
    // eslint-disable-next-line no-console
    console.log(`listening on ${PORT} POST /hooks/lamna (secret from LAMNA_WEBHOOK_SECRET)`);
  });
