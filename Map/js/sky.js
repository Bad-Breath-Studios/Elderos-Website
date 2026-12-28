// The sky around the map: a dome that changes colour through a day, stars at night, mist that closes the world
// in at its edges, and the one colour everything on the map is tinted with (ctx.tint).
import * as THREE from '../vendor/three/three.module.min.js';

export const DAY_MS = 6 * 60 * 1000;       // one full day and night

// tint: what the map's colours are multiplied by; top and horizon: the sky; stars: how visible, 0 to 1
const LOOKS = {
    day: { tint: [1, 1, 1], top: [0.25, 0.47, 0.78], horizon: [0.73, 0.83, 0.92], stars: 0 },
    dusk: { tint: [1, 0.76, 0.6], top: [0.23, 0.22, 0.43], horizon: [0.94, 0.58, 0.35], stars: 0.15 },
    night: { tint: [0.5, 0.58, 0.86], top: [0.02, 0.035, 0.08], horizon: [0.1, 0.15, 0.27], stars: 1 },
    dawn: { tint: [0.95, 0.8, 0.76], top: [0.29, 0.36, 0.58], horizon: [0.95, 0.7, 0.55], stars: 0.1 },
};
// the day as [part of the day, look]; between two entries the looks blend
const SCHEDULE = [[0, 'day'], [0.4, 'day'], [0.48, 'dusk'], [0.56, 'night'], [0.8, 'night'], [0.88, 'dawn'],
    [0.96, 'day'], [1, 'day']];

/** A word for a part of the day, for the settings slider. */
export function partName(part) {
    const p = ((part % 1) + 1) % 1;
    if (p < 0.1) return 'Morning';
    if (p < 0.3) return 'Midday';
    if (p < 0.42) return 'Afternoon';
    if (p < 0.54) return 'Dusk';
    if (p < 0.82) return 'Night';
    if (p < 0.95) return 'Dawn';
    return 'Morning';
}

const blend = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);

/** The look of the sky at a part of the day, 0 to 1 (0 is morning, about 0.68 is midnight). */
export function skyAt(part) {
    const p = ((part % 1) + 1) % 1;
    let i = 0;
    while (i < SCHEDULE.length - 2 && SCHEDULE[i + 1][0] <= p) i++;
    const [from, fromLook] = SCHEDULE[i];
    const [to, toLook] = SCHEDULE[i + 1];
    const t = to === from ? 0 : (p - from) / (to - from);
    const eased = t * t * (3 - 2 * t);
    const a = LOOKS[fromLook], b = LOOKS[toLook];
    return {
        tint: blend(a.tint, b.tint, eased), top: blend(a.top, b.top, eased),
        horizon: blend(a.horizon, b.horizon, eased), stars: a.stars + (b.stars - a.stars) * eased,
    };
}

const CORNER_STEPS = 10;

/** Points of a rounded rectangle `margin` tiles outside the world, going round once: [x, z] pairs. */
function ring(width, depth, margin) {
    const points = [];
    // x runs 0 to width, z runs -depth to 0; each corner is rounded with a quarter circle
    const corners = [[width, 0, 0], [0, 0, 1], [0, -depth, 2], [width, -depth, 3]];    // x, z, quarter turn
    for (const [x, z, quarter] of corners) {
        for (let s = 0; s <= CORNER_STEPS; s++) {
            const angle = (quarter + s / CORNER_STEPS) * Math.PI / 2;
            // inside the world (a negative margin) the corner is square: every step sits on the inset corner
            const reach = margin < 0 ? Math.SQRT2 * margin : margin;
            const at = margin < 0 ? (quarter + 0.5) * Math.PI / 2 : angle;
            points.push([x + Math.cos(at) * reach, z + Math.sin(at) * reach]);
        }
    }
    return points;
}

/** Mist lying on the sea around the world, thickening outwards into the sky's horizon colour, so the map ends in haze and not in nothing. */
/** Triangles between rings of the same number of points, with a height and an opacity per ring. */
function ringMesh(bands) {
    const positions = [];
    const colours = [];
    function strip(a, b, ya, yb, alphaA, alphaB) {       // a, b: rings with the same number of points
        for (let i = 0; i < a.length; i++) {
            const j = (i + 1) % a.length;
            const quad = [[a[i], ya, alphaA], [a[j], ya, alphaA], [b[j], yb, alphaB],
                [a[i], ya, alphaA], [b[j], yb, alphaB], [b[i], yb, alphaB]];
            for (const [[x, z], y, alpha] of quad) {
                positions.push(x, y, z);
                colours.push(1, 1, 1, alpha);
            }
        }
    }
    for (const [a, b, ya, yb, alphaA, alphaB] of bands) strip(a, b, ya, yb, alphaA, alphaB);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 4));
    return geometry;
}

const FAR_OUT = 9000;

/**
 * Open sea from the border of the world outwards, level with the map's own sea. (The big sea plane lies a little
 * lower so the two never flicker, which alone would leave a step, seen as a line, all along the border.)
 */
function outerSeaGeometry(width, depth, seaLevel) {
    // it laps a tile and a half over the border, which hides the dark rim the far-away pictures have there
    return ringMesh([[ring(width, depth, -1.5), ring(width, depth, FAR_OUT), seaLevel, seaLevel, 1, 1]]);
}

/**
 * Mist lying on the sea outside the world, thickening outwards into the sky's horizon colour, so the sea runs
 * into haze and not into nothing. It starts at the border: ports and ships stand right at the edge of the map.
 */
function mistGeometry(width, depth, seaLevel) {
    const floor = seaLevel + 0.3;
    const FROM = 0, TO = 260, RINGS = 16;       // many thin rings, so it thickens evenly with no visible steps
    const floors = [];
    for (let i = 0; i <= RINGS; i++) {
        const t = i / RINGS;
        floors.push([FROM + (TO - FROM) * t, t * t * (3 - 2 * t)]);
    }
    floors.push([FAR_OUT, 1]);
    const bands = [];
    for (let i = 0; i + 1 < floors.length; i++) {
        bands.push([ring(width, depth, floors[i][0]), ring(width, depth, floors[i + 1][0]), floor, floor,
            floors[i][1], floors[i + 1][1]]);
    }
    return ringMesh(bands);
}

/**
 * @param ctx the scene; reads ctx.tint, ctx.sea, ctx.seaColour, ctx.size
 * @returns {{ update(nowMs): void, setCycle(on): void }}
 */
export function createSky(ctx) {
    const { scene, camera, tint, sea } = ctx;
    const { width, depth, span } = ctx.size;
    const radius = span * 3;

    const top = new THREE.Color();
    const horizon = new THREE.Color();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), new THREE.ShaderMaterial({
        uniforms: { top: { value: top }, horizon: { value: horizon } },
        vertexShader: 'varying float h; void main() { h = normalize(position).y;'
            + ' gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform vec3 top; uniform vec3 horizon; varying float h;'
            + ' void main() { gl_FragColor = vec4(mix(horizon, top, pow(clamp(h, 0.0, 1.0), 0.55)), 1.0); }',
        side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    }));
    dome.renderOrder = -10;
    dome.frustumCulled = false;
    scene.add(dome);

    const starPoints = [];
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;     // the same sky on every visit
    for (let i = 0; i < 700; i++) {
        const turn = random() * Math.PI * 2;
        const up = 0.08 + random() * 0.92;
        const flat = Math.sqrt(1 - up * up);
        starPoints.push(Math.cos(turn) * flat * radius * 0.95, up * radius * 0.95, Math.sin(turn) * flat * radius * 0.95);
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starPoints, 3));
    const stars = new THREE.Points(starGeometry, new THREE.PointsMaterial({
        color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0,
        depthWrite: false, depthTest: false, fog: false,
    }));
    stars.renderOrder = -9;
    stars.frustumCulled = false;
    scene.add(stars);

    const outerSeaLook = sea.material.clone();
    outerSeaLook.color = sea.material.color;        // one colour object: the time of day reaches both
    outerSeaLook.polygonOffset = true;              // wins over the map's own sea where the two overlap
    outerSeaLook.polygonOffsetFactor = -2;
    outerSeaLook.polygonOffsetUnits = -2;
    const outerSea = new THREE.Mesh(outerSeaGeometry(width, depth, ctx.seaLevel), outerSeaLook);
    outerSea.frustumCulled = false;
    scene.add(outerSea);

    const mist = new THREE.Mesh(mistGeometry(width, depth, ctx.seaLevel), new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    }));
    mist.material.color = horizon;
    mist.renderOrder = 5;
    mist.frustumCulled = false;
    scene.add(mist);
    scene.background = horizon;
    scene.fog.color = horizon;

    let cycle = true;
    let part = 0;               // the time of day, 0 to 1
    let last = null;
    let drawn = -1;

    function show() {
        const look = skyAt(part);
        tint.setRGB(...look.tint);
        top.setRGB(...look.top);
        horizon.setRGB(...look.horizon);
        stars.material.opacity = look.stars;
        stars.visible = look.stars > 0.01;
        sea.material.color.copy(ctx.seaColour).multiply(tint);
        drawn = part;
    }
    show();

    return {
        update(nowMs) {
            dome.position.copy(camera.position);
            stars.position.copy(camera.position);
            if (cycle && last !== null) part = (part + (nowMs - last) / DAY_MS) % 1;
            last = nowMs;
            if (Math.abs(part - drawn) >= 0.0005) show();       // colours change slowly: a few updates a second
        },
        /** On: time passes. Off: it stays the time it is. */
        setCycle(on) { cycle = on; },
        /** Jumps to a time of day, 0 to 1. */
        setPart(value) {
            part = ((value % 1) + 1) % 1;
            show();
        },
        part: () => part,
    };
}
