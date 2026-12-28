// Unit tests of the world map's pure helpers.   usage: node --test tools/map-e2e/unit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { tileToViewer, squareOrigin, parseHeights, heightAt, dataBase, parseStart } from '../../Map/js/world-data.js';

const world = { originTile: [960, 2048], heights: { width: 129, height: 129, scale: 128 } };

test('tile to viewer puts north at minus z', () => {
    assert.deepEqual(tileToViewer(world, 960, 2048), { x: 0, z: 0 });
    assert.deepEqual(tileToViewer(world, 970, 2058), { x: 10, z: -10 });
});

test('square origin is its south-west corner', () => {
    assert.deepEqual(squareOrigin(world, 16, 33), { x: 64, z: -64 });
});

test('heights parse as little-endian int16 over scale', () => {
    const buf = new ArrayBuffer(129 * 129 * 2);
    new DataView(buf).setInt16((3 * 129 + 2) * 2, 256, true);
    const h = parseHeights(buf, 129, 129, 128);
    assert.equal(h.at(2, 3), 2);
    assert.equal(h.at(0, 0), 0);
    assert.equal(h.at(-1, 0), 0);
    assert.equal(h.at(129, 0), 0);
});

test('heightAt blends between corners and is 0 outside', () => {
    const buf = new ArrayBuffer(129 * 129 * 2);
    new DataView(buf).setInt16((0 * 129 + 1) * 2, 128, true);   // corner (1,0) is 1 tile high
    const h = parseHeights(buf, 129, 129, 128);
    assert.equal(heightAt(h, world, 960.5, 2048), 0.5);
    assert.equal(heightAt(h, world, 961, 2048), 1);
    assert.equal(heightAt(h, world, 0, 0), 0);
});

test('data base is local only on localhost', () => {
    assert.equal(dataBase({ hostname: 'localhost', search: '?data=local' }), '/data/');
    assert.equal(dataBase({ hostname: '127.0.0.1', search: '?data=local' }), '/data/');
    assert.equal(dataBase({ hostname: 'map.elderos.io', search: '?data=local' }), null);
    assert.equal(dataBase({ hostname: 'localhost', search: '' }), null);
});

test('start position comes from a tile fragment only', () => {
    assert.deepEqual(parseStart('#1622,2336'), { tileX: 1622, tileY: 2336, distance: 120 });
    assert.deepEqual(parseStart('#1622,2336,60'), { tileX: 1622, tileY: 2336, distance: 60 });
    assert.equal(parseStart('#tour'), null);
    assert.equal(parseStart(''), null);
    assert.equal(parseStart('#1622,2336,abc'), null);
});
