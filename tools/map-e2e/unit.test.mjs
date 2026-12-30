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
    assert.equal(dataBase({ hostname: 'map.elderos.io', search: '', pathname: '/' }), '/data/');
    assert.equal(dataBase({ hostname: 'xmap.elderos.io', search: '?data=local', pathname: '/' }), null);
    assert.equal(dataBase({ hostname: 'localhost', search: '' }), null);
    const token = 'ab'.repeat(20);
    assert.equal(dataBase({ hostname: 'cdn.elderos.io', search: '', pathname: `/world/${token}/` }), 'data/');
    assert.equal(dataBase({ hostname: 'cdn.elderos.io', search: '', pathname: `/world/${token}/x/` }), null);
    assert.equal(dataBase({ hostname: 'cdn.elderos.io', search: '', pathname: '/world/short/' }), null);
});

test('start position comes from a tile fragment only', () => {
    assert.deepEqual(parseStart('#1622,2336'), { tileX: 1622, tileY: 2336, distance: 120 });
    assert.deepEqual(parseStart('#1622,2336,60'), { tileX: 1622, tileY: 2336, distance: 60 });
    assert.equal(parseStart('#tour'), null);
    assert.equal(parseStart(''), null);
    assert.equal(parseStart('#1622,2336,abc'), null);
});

// ── residency ──
import { wanted, toDrop, distanceToSquare, squareKey, DEFAULT_SETTINGS } from '../../Map/js/residency.js';

const grid = { originTile: [960, 2048], squares: [] };
for (let x = 15; x <= 19; x++) for (let y = 32; y <= 36; y++) if (!(x === 19 && y === 36)) grid.squares.push([x, y]);
// viewer target over the middle of square (17,34): tile (1120, 2208)
const middle = { x: 1120 - 960, z: 2048 - 2208 };

test('distance to a square is 0 inside it and grows outside', () => {
    assert.equal(distanceToSquare(grid, middle, [17, 34]), 0);
    assert.equal(distanceToSquare(grid, middle, [18, 34]), 32);
    assert.equal(distanceToSquare(grid, middle, [15, 34]), 96);
});

test('nothing is wanted when the camera is far away', () => {
    assert.deepEqual(wanted(grid, middle, DEFAULT_SETTINGS.nearDistance + 1), []);
});

test('close up, the squares within the load radius are wanted, nearest first, only those that exist', () => {
    const tight = wanted(grid, middle, 100, { ...DEFAULT_SETTINGS, loadRadius: 60 }).map(squareKey);
    assert.equal(tight[0], '17_34');
    assert.equal(tight.length, 9);                     // the square and its eight neighbours (32 or 45 tiles away)
    assert.ok(!tight.includes('15_34'));               // 96 tiles away
    const wide = wanted(grid, middle, 100).map(squareKey);
    assert.equal(wide.length, 13);                     // plus the four squares two steps away in a straight line
    assert.ok(wide.includes('15_34'));
    assert.ok(!wide.includes('19_36'));                // not in the world
});

test('the cap keeps the nearest squares', () => {
    const list = wanted(grid, middle, 100, { ...DEFAULT_SETTINGS, maxHeld: 3 });
    assert.equal(list.length, 3);
    assert.equal(squareKey(list[0]), '17_34');
});

test('held squares are dropped when out of range, over the cap, or when the camera leaves', () => {
    const held = [[17, 34], [18, 34], [15, 32]];
    assert.deepEqual(toDrop(grid, middle, 100, held), []);
    assert.deepEqual(toDrop(grid, middle, 100, held, { ...DEFAULT_SETTINGS, keepRadius: 60 }), ['15_32']);
    assert.deepEqual(toDrop(grid, middle, 100, held, { ...DEFAULT_SETTINGS, maxHeld: 1 }), ['18_34', '15_32']);
    assert.deepEqual(toDrop(grid, middle, 350, held), []);                       // inside the leave margin
    assert.deepEqual(toDrop(grid, middle, 500, held).sort(), ['15_32', '17_34', '18_34']);
});

// ── search and addresses ──
import { search } from '../../Map/js/search.js';
import { formatAddress, placeFromAddress } from '../../Map/js/address.js';

const places = [
    { id: 'elderia', type: 'kingdom', name: 'Elderia', tile: [1622, 2364] },
    { id: 'edgeville', type: 'town', name: 'Edgeville', tile: [1856, 2453] },
    { id: 'bank-bank-1620-2330', type: 'bank', name: 'Bank', tile: [1620, 2330] },
    { id: 'shop-ellis-1500-2300', type: 'shop', name: 'Ellis', tile: [1500, 2300] },
    { id: 'warriors-guild', type: 'place', name: "Warriors' Guild", tile: [1686, 2400] },
];

test('search ranks a name that starts with the text first, and kingdoms before towns', () => {
    // names that start with the text, then a name that only contains it
    assert.deepEqual(search(places, 'e').map((m) => m.id),
        ['elderia', 'edgeville', 'shop-ellis-1500-2300', 'warriors-guild']);
    assert.deepEqual(search(places, 'guild').map((m) => m.id), ['warriors-guild']);
    assert.deepEqual(search(places, '  '), []);
    assert.deepEqual(search(places, 'zzz'), []);
});

test('search finds a kind by its word, after names', () => {
    assert.deepEqual(search(places, 'shop', { shop: 'Shop' }).map((m) => m.id), ['shop-ellis-1500-2300']);
    assert.equal(search(places, 'e', {}, 2).length, 2);
});

test('an address is a tile or a marker id', () => {
    assert.equal(formatAddress(1622.4, 2335.6, 39.7), '#1622,2336,40');
    assert.deepEqual(placeFromAddress('#1622,2336,40', places), { tileX: 1622, tileY: 2336, distance: 40 });
    const byId = placeFromAddress('#edgeville', places);
    assert.equal(byId.tileX, 1856);
    assert.equal(byId.distance, 200);
    assert.equal(byId.marker.id, 'edgeville');
    assert.equal(placeFromAddress('#nowhere', places), null);
    assert.equal(placeFromAddress('', places), null);
});

// ── tour steps ──
import { nearRay, frontYaw } from '../../Map/js/hover.js';
import { createTourSteps, stopView, tourStart, tourAddress } from '../../Map/js/tour.js';

test('tour steps start, move within the ends, jump and leave', () => {
    const stops = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const steps = createTourSteps(stops);
    assert.equal(steps.running, false);
    assert.equal(steps.stop, null);
    assert.equal(steps.next(), null);                 // not running: nothing happens
    assert.equal(steps.start().id, 'a');
    assert.equal(steps.isFirst, true);
    assert.equal(steps.previous().id, 'a');           // stays on the first
    assert.equal(steps.next().id, 'b');
    assert.equal(steps.next().id, 'c');
    assert.equal(steps.isLast, true);
    assert.equal(steps.next().id, 'c');               // stays on the last
    assert.equal(steps.goTo(0).id, 'a');
    assert.equal(steps.goTo(99).id, 'c');
    steps.leave();
    assert.equal(steps.running, false);
    assert.equal(createTourSteps([]).start(), null);  // no stops: no tour
});

test('a stop gives the scene its tile, distance and angles', () => {
    assert.deepEqual(stopView({ tile: [1622, 2364], distance: 15, yaw: 90, pitch: 50 }),
        { tileX: 1622, tileY: 2364, distance: 15, yaw: 90, pitch: 50 });
});

test('an address can start a tour, at a named tour and stop too', () => {
    const tours = [
        { id: 'elderos', stops: [{ id: 'overview' }] },
        { id: 'elderia', stops: [{ id: 'overview' }, { id: 'throne-room' }] },
    ];
    assert.deepEqual(tourStart('#tour', tours), { tour: 0, stop: 0 });
    assert.deepEqual(tourStart('#tour/elderia', tours), { tour: 1, stop: 0 });
    assert.deepEqual(tourStart('#tour/elderia/throne-room', tours), { tour: 1, stop: 1 });
    assert.deepEqual(tourStart('#tour/unknown/throne-room', tours), { tour: 0, stop: 0 });
    assert.equal(tourStart('#1622,2336,40', tours), null);
    assert.equal(tourStart('#tour', []), null);
    assert.deepEqual(tourStart('', tours), { tour: 0, stop: 0 });
    assert.deepEqual(tourStart('#', tours), { tour: 0, stop: 0 });
    assert.equal(tourStart('', []), null);
    assert.equal(tourAddress(tours[1], tours[1].stops[1]), '#tour/elderia/throne-room');
});

// ── detail levels ──
import { DETAIL, pickDetail } from '../../Map/js/residency.js';

test('detail: a stored choice wins, phones start low, the rest medium', () => {
    const phone = { touch: true, screenWidth: 390, screenHeight: 844 };
    const desktop = { touch: false, screenWidth: 1920, screenHeight: 1080 };
    const tablet = { touch: true, screenWidth: 820, screenHeight: 1180 };
    assert.equal(pickDetail(null, phone), 'low');
    assert.equal(pickDetail(null, desktop), 'medium');
    assert.equal(pickDetail(null, tablet), 'medium');
    assert.equal(pickDetail('high', phone), 'high');
    assert.equal(pickDetail('nonsense', desktop), 'medium');
    assert.equal(DETAIL.low.live, false);
    assert.ok(DETAIL.low.maxHeld < DETAIL.medium.maxHeld && DETAIL.medium.maxHeld < DETAIL.high.maxHeld);
});

// ── middle-distance pieces ──
import { midSettings } from '../../Map/js/mid.js';

test('mid pieces reach further the further out the camera is, within limits', () => {
    assert.equal(midSettings(100, 40).loadRadius, 170);
    assert.equal(midSettings(600, 40).loadRadius, 450);
    assert.equal(midSettings(5000, 40).loadRadius, 800);
    assert.equal(midSettings(600, 40).maxHeld, 40);
    assert.ok(midSettings(600, 40).keepRadius > midSettings(600, 40).loadRadius);
});

// ── sky and settings ──
import { skyAt } from '../../Map/js/sky.js';
import { readSwitches, SWITCH_DEFAULTS } from '../../Map/js/settings.js';

test('the sky follows the sun: white light by day, blue and starry at night, and it loops', () => {
    const noon = skyAt(0.135);
    assert.ok(noon.altitude > 30 && noon.stars === 0);
    assert.deepEqual(noon.tint, [1, 1, 1]);
    assert.equal(skyAt(0).stars, 0);
    const night = skyAt(0.635);
    assert.equal(night.stars, 1);
    assert.equal(night.daylight, 0);
    assert.ok(night.tint[0] < 0.7 && night.tint[2] > night.tint[0]);     // darker and bluer than day
    const sunset = skyAt(0.385);
    assert.ok(Math.abs(sunset.altitude) < 1 && sunset.sun[0] < 0);       // on the horizon, in the west
    assert.ok(sunset.horizon[0] > sunset.horizon[2]);                    // a warm horizon
    assert.ok(skyAt(0.885).sun[0] > 0);                                   // it rises in the east
    assert.deepEqual(skyAt(1.2), skyAt(0.2));
});

test('remembered switches: saved true or false wins, anything else is the default', () => {
    assert.deepEqual(readSwitches(null), SWITCH_DEFAULTS);
    assert.deepEqual(readSwitches('not json'), SWITCH_DEFAULTS);
    assert.equal(readSwitches('{"npcNames":false,"dayNight":"yes"}').npcNames, false);
    assert.equal(readSwitches('{"npcNames":false,"dayNight":"yes"}').dayNight, true);
});

import { partName } from '../../Map/js/sky.js';

test('a part of the day has a word', () => {
    assert.equal(partName(0), 'Morning');
    assert.equal(partName(0.135), 'Midday');
    assert.equal(partName(0.3), 'Afternoon');
    assert.equal(partName(0.385), 'Dusk');
    assert.equal(partName(0.635), 'Night');
    assert.equal(partName(0.885), 'Dawn');
    assert.equal(partName(1.99), 'Morning');
});

import { flattenLights } from '../../Map/js/lights.js';

test('lights are placed in the world by their square, and bad entries are skipped', () => {
    const world = { originTile: [960, 2048] };
    const lights = flattenLights(world, {
        '15_32': [[1.5, 10, -2.5, 1.6, 8, 1, 0.5, 0, 1, 1]],
        '16_32': [[0.5, 4, -0.5, 2, 6, 1, 1, 1, 0.2, 0, 2], [1, 2, 3]],
        nonsense: [[0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
    });
    assert.equal(lights.count, 2);
    assert.deepEqual(lights.place.slice(0, 4), [1.5, 10, -2.5, 1.6]);
    assert.equal(lights.place[4], 64.5);                 // one square east
    assert.deepEqual(lights.colour.slice(0, 3), [0.95, 0.475, 0]);
    assert.equal(lights.kind[0], 1);
    assert.deepEqual(lights.level, [0, 2]);              // the level is 0 when a light does not give one
});

import { lightBand, lightUv } from '../../Map/js/lightmap.js';

test('lamp light: roofs get none, upper floors their own picture, and the picture has north at v = 1', () => {
    assert.equal(lightBand('roof', 1), null);
    assert.equal(lightBand('ground', 0), 0);
    assert.equal(lightBand('objects', 2), 1);
    assert.deepEqual(lightUv(640, -352, 1280, 704), [0.5, 0.5]);
    assert.deepEqual(lightUv(0, -704, 1280, 704), [0, 1]);
});

import { tourStep } from '../../Map/js/tour.js';

test('Next runs through every tour and then starts over; Previous goes back across tours', () => {
    const sizes = [2, 3];
    assert.deepEqual(tourStep(sizes, 0, 0, true), { tour: 0, stop: 1 });
    assert.deepEqual(tourStep(sizes, 0, 1, true), { tour: 1, stop: 0 });       // on to the next tour
    assert.deepEqual(tourStep(sizes, 1, 2, true), { tour: 0, stop: 0 });       // after the last: from the start
    assert.deepEqual(tourStep(sizes, 1, 0, false), { tour: 0, stop: 1 });      // back into the tour before
    assert.equal(tourStep(sizes, 0, 0, false), null);
    assert.deepEqual(tourStep([4], 0, 3, true), { tour: 0, stop: 0 });         // a single tour loops
});

test('the camera faces an NPC from the front', () => {
    assert.equal(frontYaw('npc_3148_0'), 0);         // it faces south: look north at it
    assert.equal(frontYaw('npc_3148_1'), 90);
    assert.equal(frontYaw('npc_3148_2'), 180);
    assert.equal(frontYaw('npc_3148_3'), 270);
    assert.equal(frontYaw('loc_1234'), null);
});

test('pointing lists the NPCs the ray passes close to, the closest pass first', () => {
    const down = { x: 0, y: -Math.SQRT1_2, z: -Math.SQRT1_2 };       // looking north and down at 45 degrees
    const eye = { x: 0, y: 10, z: 10 };
    const things = [{ x: 0.6, y: 0, z: 0, height: 1.5 }, { x: 0.1, y: 0, z: 0, height: 1.5 }, { x: 3, y: 0, z: 0, height: 1.5 }];
    const found = nearRay(eye, down, things);
    assert.deepEqual(found.map((entry) => entry.index), [1, 0]);     // three tiles to the side is left out
    assert.ok(Math.abs(found[0].gap - 0.1) < 1e-9);
    assert.equal(nearRay(eye, down, things, 5).length, 0);          // too far to point at
    assert.equal(nearRay({ x: 0, y: 10, z: -20 }, down, things).length, 0);      // everything is behind the ray
});

import { readMuted, buttonLabel } from '../../Map/js/music.js';

test('the music is on unless the visitor turned it off', () => {
    assert.equal(readMuted(null), false);
    assert.equal(readMuted('on'), false);
    assert.equal(readMuted('garbage'), false);
    assert.equal(readMuted('off'), true);
    assert.equal(buttonLabel(false), 'Turn the music off');
    assert.equal(buttonLabel(true), 'Turn the music on');
});

// ── the "in development" notice ──
import { mustShow, VERSION } from '../../Map/js/notice.js';

test('the notice shows until this version of it was accepted', () => {
    assert.equal(mustShow(null), true);
    assert.equal(mustShow('0'), true);
    assert.equal(mustShow(VERSION), false);
});
