// Serves the world map page locally with an export folder, the way map.elderos.io will.
// usage: node tools/map-e2e/serve.mjs <export folder> [port]        then open http://localhost:8791/?data=local
// "/" is Map/, "/shared/" is shared/, "/data/" is the export folder. Sends Map/.htaccess's Content-Security-Policy.
// Listens on 127.0.0.1 only.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const dataDir = process.argv[2] ? resolve(process.argv[2]) : null;
const port = Number(process.argv[3] || 8791);
if (!dataDir) {
    console.error('usage: node tools/map-e2e/serve.mjs <export folder> [port]');
    process.exit(2);
}

const TYPES = {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript',
    '.mjs': 'application/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary',
    '.bin': 'application/octet-stream', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
    '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2',
};
const csp = /Content-Security-Policy "([^"]+)"/.exec(readFileSync(join(root, 'Map/.htaccess'), 'utf8'))?.[1];

function target(path) {
    const mounts = [['/data/', dataDir], ['/shared/', join(root, 'shared')], ['/', join(root, 'Map')]];
    for (const [prefix, dir] of mounts) {
        if (!path.startsWith(prefix)) continue;
        const file = normalize(join(dir, path.slice(prefix.length) || 'index.html'));
        return file === dir || file.startsWith(dir + sep) ? file : null;   // never above the mount
    }
    return null;
}

createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
    const file = target(path);
    try {
        if (!file) throw new Error('outside');
        const body = await readFile(file);
        const headers = { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' };
        if (csp && extname(file) === '.html') headers['Content-Security-Policy'] = csp;
        response.writeHead(200, headers);
        response.end(body);
    } catch {
        response.writeHead(404, { 'Content-Type': 'text/plain' });
        response.end('not found');
    }
}).listen(port, '127.0.0.1', () => console.log(`world map at http://localhost:${port}/?data=local  (data: ${dataDir})`));
