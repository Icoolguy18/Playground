import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };

export function createPlaygroundServer() {
    return http.createServer(async (request, response) => {
        try {
            const url = new URL(request.url, 'http://localhost');
            // Keep the browser URL aligned with the document's real directory.
            // Serving this file under '/' breaks every relative asset and module URL.
            if (['/', '/frontend', '/frontend/'].includes(url.pathname)) {
                response.writeHead(302, { Location: '/frontend/playground.html' + url.search, 'Cache-Control': 'no-store' });
                response.end();
                return;
            }
            const pathname = decodeURIComponent(url.pathname);
            const segments = pathname.split(/[\\/]+/);
            if (segments.some(part => part.startsWith('.') || part.includes(':') || part.includes('\0'))) {
                response.writeHead(403); response.end('Forbidden'); return;
            }
            const target = path.resolve(root, '.' + pathname);
            const relative = path.relative(root, target);
            if (relative.startsWith('..') || path.isAbsolute(relative)) { response.writeHead(403); response.end('Forbidden'); return; }
            const content = await readFile(target);
            response.writeHead(200, { 'Content-Type': `${mime[path.extname(target)] || 'application/octet-stream'}; charset=utf-8`, 'Cache-Control': 'no-store' });
            response.end(content);
        } catch { response.writeHead(404); response.end('Not found'); }
    });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const port = Number(process.env.PORT || 4173);
    createPlaygroundServer().listen(port, '127.0.0.1', () => console.log(`Model Playground: http://127.0.0.1:${port}`));
}
