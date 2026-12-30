// World map data: where things are (pure helpers) and fetching the export's index files.
// Viewer space: one unit is one tile, x = east, y = up, z = minus north.

const SQUARE_TILES = 64;
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const LOCAL_BASE = '/data/';
const PUBLIC_HOST = 'map.elderos.io';
const PUBLIC_BASE = '/data/';
// A secret link on the CDN shows the team a copy: the page with its map files next to it.
const SECRET_LINK = /^\/world\/[0-9a-f]{40}\/$/;
const SECRET_BASE = 'data/';

/** World tile to viewer x and z. */
export function tileToViewer(world, tileX, tileY) {
    return { x: tileX - world.originTile[0], z: world.originTile[1] - tileY };
}

/** Viewer x and z of a map square's south-west corner. */
export function squareOrigin(world, squareX, squareY) {
    return tileToViewer(world, squareX * SQUARE_TILES, squareY * SQUARE_TILES);
}

/** The height grid of heights.bin: little-endian int16, one row per north index. `at` is 0 outside the grid. */
export function parseHeights(buffer, width, height, scale) {
    const view = new DataView(buffer);
    return {
        width,
        height,
        at(ix, iy) {
            if (ix < 0 || iy < 0 || ix >= width || iy >= height) return 0;
            return view.getInt16((iy * width + ix) * 2, true) / scale;
        },
    };
}

/** Ground height in tiles at a world tile position (fractions allowed), blended between the four corners. */
export function heightAt(heights, world, tileX, tileY) {
    const gx = tileX - world.originTile[0];
    const gy = tileY - world.originTile[1];
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const fx = gx - ix;
    const fy = gy - iy;
    const south = heights.at(ix, iy) * (1 - fx) + heights.at(ix + 1, iy) * fx;
    const north = heights.at(ix, iy + 1) * (1 - fx) + heights.at(ix + 1, iy + 1) * fx;
    return south * (1 - fy) + north * fy;
}

/**
 * Where the export files are: on the public map's own address, next to the page behind a secret link, or a local copy
 * (`?data=local` on a local address reads `/data/`). Null means there is no map to show.
 */
export function dataBase(location) {
    if (location.hostname === PUBLIC_HOST) return PUBLIC_BASE;
    if (SECRET_LINK.test(location.pathname || '')) return SECRET_BASE;
    const local = LOCAL_HOSTS.includes(location.hostname);
    if (local && new URLSearchParams(location.search).get('data') === 'local') return LOCAL_BASE;
    return null;
}

/**
 * A start position from the address: `#<tileX>,<tileY>` or `#<tileX>,<tileY>,<distance>` (distance in tiles).
 * Null when the fragment is anything else.
 */
export function parseStart(hash) {
    const m = /^#(\d{1,5}),(\d{1,5})(?:,(\d{1,4}))?$/.exec(hash || '');
    if (!m) return null;
    return { tileX: Number(m[1]), tileY: Number(m[2]), distance: m[3] ? Number(m[3]) : 120 };
}

async function fetchOk(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    return response;
}

/** Loads world.json and its height grid. */
export async function loadWorld(base) {
    const world = await (await fetchOk(`${base}world.json`)).json();
    const h = world.heights;
    const buffer = await (await fetchOk(`${base}${h.file}?v=${encodeURIComponent(world.version)}`)).arrayBuffer();
    return { world, heights: parseHeights(buffer, h.width, h.height, h.scale) };
}
