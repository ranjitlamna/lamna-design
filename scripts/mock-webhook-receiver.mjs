#!/usr/bin/env node
/**
 * WS-X-32 — tiny HTTP server that logs POST bodies (webhook integration smoke).
 * Usage: node scripts/mock-webhook-receiver.mjs 9999
 */
import http from 'node:http';

const port = Number(process.argv[2] ?? 9999);
const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
    return;
  }
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks).toString('utf8');
    // eslint-disable-next-line no-console
    console.log(new Date().toISOString(), req.method, req.url, body.slice(0, 4000));
    res.writeHead(204);
    res.end();
  });
});
server.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`mock webhook receiver on http://localhost:${port} (POST any path)`);
});
