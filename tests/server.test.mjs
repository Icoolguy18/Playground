import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createPlaygroundServer } from '../scripts/serve.mjs';

test('root redirect keeps page, assets, and every imported module reachable over HTTP', async () => {
    const server = createPlaygroundServer();
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    try {
        const redirect = await fetch(origin + '/', { redirect: 'manual' });
        assert.equal(redirect.status, 302);
        assert.equal(redirect.headers.get('location'), '/frontend/playground.html');
        const response = await fetch(origin + '/');
        assert.equal(response.status, 200);
        assert.equal(new URL(response.url).pathname, '/frontend/playground.html');
        const html = await response.text();
        assert.match(html, /<title>Model Playground<\/title>/);
        assert.doesNotMatch(html, /paper clay/i);
        const assets = [...html.matchAll(/(?:href|src)="([^"]+\.(?:css|js))"/g)].map(match => new URL(match[1], response.url));
        const seen = new Set();
        async function checkModule(url) {
            if (seen.has(url.href)) return;
            seen.add(url.href);
            const resource = await fetch(url);
            assert.equal(resource.status, 200, url.href);
            assert.match(resource.headers.get('content-type'), /text\/javascript/);
            const script = await resource.text();
            for (const match of script.matchAll(/(?:from\s*|import\s*)['"]([^'"]+)['"]/g)) {
                if (match[1].startsWith('.')) await checkModule(new URL(match[1], url));
            }
        }
        for (const url of assets) {
            if (url.pathname.endsWith('.js')) await checkModule(url);
            else {
                const css = await fetch(url);
                assert.equal(css.status, 200, url.href);
                assert.match(css.headers.get('content-type'), /text\/css/);
                assert.match(await css.text(), /--paper:/);
            }
        }
        // main.js plus every module it imports, directly or indirectly (11 today).
        assert(seen.size >= 10, 'The production module graph must be checked.');
        const directory = await fetch(origin + '/frontend/', { redirect: 'manual' });
        assert.equal(directory.headers.get('location'), '/frontend/playground.html');
        const query = await fetch(origin + '/?test=1', { redirect: 'manual' });
        assert.equal(query.headers.get('location'), '/frontend/playground.html?test=1');
        assert.equal((await fetch(origin + '/.git/config')).status, 403);
        assert.equal((await fetch(origin + '/missing.js')).status, 404);
    } finally {
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
    }
});
