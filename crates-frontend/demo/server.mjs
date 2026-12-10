import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCatalog } from './api.mjs';
import { artwork } from './catalog.mjs';

const root = fileURLToPath(new URL('../dist/crates-demo', import.meta.url));
const index = await readFile(resolve(root, 'index.html'));
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
const sessions = new Map();
const contentTypes = {
  '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2'
};

function send(response, status, body, type = 'text/plain; charset=utf-8') {
  response.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  response.end(body);
}

function redirect(response, location) {
  response.writeHead(302, { Location: location, 'Cache-Control': 'no-store' }).end();
}

function session(request, response) {
  const id = request.headers.cookie?.match(/(?:^|;\s*)crates_demo=([\w-]+)/)?.[1];
  if (sessions.has(id)) return sessions.get(id);

  const newId = randomUUID();
  if (sessions.size >= 200) sessions.delete(sessions.keys().next().value);
  const catalog = createCatalog();
  sessions.set(newId, catalog);
  response.setHeader('Set-Cookie', 'crates_demo=' + newId + '; Path=/; HttpOnly; SameSite=Lax');
  return catalog;
}

async function handle(request, response) {
  const url = new URL(request.url, 'http://localhost');
  const path = decodeURIComponent(url.pathname);

  if (path === '/demo-api/v1/auth/login') {
    return redirect(response, '/auth/callback?token=crates-demo-session');
  }
  if (path.startsWith('/demo-api/v1/')) {
    const type = 'application/json; charset=utf-8';
    if (request.headers['x-crates-auth-token'] !== 'crates-demo-session') {
      return send(response, 401, JSON.stringify({ error: 'Demo session required' }), type);
    }
    let raw = '';
    for await (const chunk of request) {
      raw += chunk;
      if (raw.length > 65536) return send(response, 413, 'Request too large');
    }
    const catalog = session(request, response);
    const body = catalog.request(request.method, path.slice('/demo-api/v1/'.length), url.searchParams, raw ? JSON.parse(raw) : {});
    if (body === undefined) return send(response, 404, JSON.stringify({ error: 'Demo resource not found' }), type);
    return send(response, body === null ? 204 : 200, JSON.stringify(body), type);
  }

  const cover = path.match(/^\/demo-art\/([1-9]\d*)\.svg$/);
  if (cover) return send(response, 200, artwork(Number(cover[1])), 'image/svg+xml');
  if (path.startsWith('/demo-public/')) {
    const location = session(request, response).publicRoute(path.slice('/demo-public/'.length).split('/'));
    return location ? redirect(response, location) : send(response, 404, 'Demo collection not found');
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') return send(response, 405, 'Method not allowed');

  const extension = extname(path);
  if (!extension) {
    session(request, response);
    return send(response, 200, index, 'text/html; charset=utf-8');
  }
  const file = resolve(root, '.' + path);
  if (!file.startsWith(root + sep)) return send(response, 404, 'Not found');
  try {
    const content = await readFile(file);
    return send(response, 200, content, contentTypes[extension] ?? 'application/octet-stream');
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'EISDIR') throw error;
    return send(response, 404, 'Not found');
  }
}

createServer((request, response) => {
  handle(request, response).catch(error => {
    if (error instanceof SyntaxError || error instanceof URIError) return send(response, 400, 'Invalid request');
    console.error(error);
    send(response, 500, 'Demo server error');
  });
}).listen(port, host, () => console.log('Crates demo listening on ' + host + ':' + port));
