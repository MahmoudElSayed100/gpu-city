// Serves dist/ under /gpu-city/, the path it has online.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replaceAll('\\', '/');
  if (!path.startsWith('/gpu-city/')) return void res.writeHead(404).end();
  const file = path === '/gpu-city/' ? 'index.html' : path.slice('/gpu-city/'.length);
  try {
    const body = await readFile(join('dist', file));
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(4173, () => console.log('http://localhost:4173/gpu-city/'));
