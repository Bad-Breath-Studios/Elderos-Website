// The sky around the map: a dome coloured by where the sun stands, the sun and the moon, stars at night, mist that
// closes the world in at its edges, and the one colour everything on the map is tinted with (ctx.tint).
import * as THREE from '../vendor/three/three.module.min.js';

export const DAY_MS = 6 * 60 * 1000;       // one full day and night

// Sky colours by the height of the sun in degrees, and the way the sky is put together from them (the sun-side
// horizon, the glow, the disc), follow the day and night sky of the 117 HD plugin. See vendor/117hd-LICENSE.txt.
const hex = (text) => [1, 3, 5].map((at) => parseInt(text.slice(at, at + 2), 16) / 255);
const profile = (rows) => rows.map(([altitude, colour]) => [altitude, hex(colour)]);
const ZENITH = profile([[-30, '#010104'], [-15, '#060D20'], [-12, '#10264D'], [-8, '#284878'], [-3, '#465E8C'],
    [0, '#645078'], [5, '#788CB4'], [15, '#6496C8'], [30, '#5A91C8'], [50, '#558CC3'], [90, '#5087BE']]);
const HORIZON = profile([[-30, '#010205'], [-15, '#20100E'], [-12, '#482B30'], [-8, '#785450'], [-3, '#8C5046'],
    [0, '#DC8250'], [5, '#E6AA78'], [10, '#C8B4A0'], [20, '#AAAFB9'], [30, '#96A5BE'], [50, '#8CA0BE'],
    [90, '#879BB9']]);
const SUN_GLOW = profile([[-30, '#000000'], [-18, '#000000'], [-15, '#140704'], [-12, '#32120C'], [-8, '#59271B'],
    [-5, '#783629'], [-2, '#B45032'], [0, '#FF9650'], [5, '#FFC882'], [15, '#FFE6B4'], [30, '#FFFADC'],
    [50, '#FFFFF0'], [90, '#FFFFFA']]);

const NOON = 0.135;             // part of the day when the sun is highest; the day starts mid-morning
const TILT = Math.PI * 0.3;     // the sun's path leans far to the south: it stays low enough to be seen
const SHOWN_HEIGHT = 1 / 3;
const NIGHT_TINT = [0.5, 0.58, 0.86];
const LOW_SUN_TINT = [1, 0.8, 0.64];
const NIGHT_HORIZON = [0.05, 0.08, 0.15];       // the night keeps a little blue, so the land can still be read
const NIGHT_ZENITH = [0.01, 0.02, 0.05];
const NIGHT_HAZE = [0.1, 0.105, 0.125];        // night mist is grey, so it does not read as water

const blend = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);
const step = (from, to, x) => {
    const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
    return t * t * (3 - 2 * t);
};

function at(rows, altitude) {
    if (altitude <= rows[0][0]) return rows[0][1];
    for (let i = 0; i + 1 < rows.length; i++) {
        if (altitude <= rows[i + 1][0]) {
            return blend(rows[i][1], rows[i + 1][1], (altitude - rows[i][0]) / (rows[i + 1][0] - rows[i][0]));
        }
    }
    return rows[rows.length - 1][1];
}

/**
 * The sky at a part of the day, 0 to 1 (0 is mid-morning, 0.135 noon, 0.385 sunset, 0.635 midnight, 0.885 sunrise).
 * sun: where it stands (x east, y up, z south); altitude: its height in degrees; daylight: 1 by day, 0 in deep
 * night; tint: what the map's colours are multiplied by; stars: how visible, 0 to 1.
 */
export function skyAt(part) {
    const p = ((part % 1) + 1) % 1;
    const turn = (p - NOON) * Math.PI * 2;
    const sun = [-Math.sin(turn), Math.cos(turn) * Math.cos(TILT), Math.cos(turn) * Math.sin(TILT)];
    const altitude = Math.asin(sun[1]) * 180 / Math.PI;
    const night = 1 - step(-16, -2, altitude);
    const byDay = blend(LOW_SUN_TINT, [1, 1, 1], step(2, 26, altitude));
    // The camera looks down at the map and can never look far up, so the discs are drawn at a third of their
    // real height: the sun and the moon stay in view near the horizon all day. Colours follow the real height.
    const shown = Math.asin(sun[1]) * SHOWN_HEIGHT;
    const flat = Math.hypot(sun[0], sun[2]) || 1;
    const sunShown = [sun[0] / flat * Math.cos(shown), Math.sin(shown), sun[2] / flat * Math.cos(shown)];
    return {
        sun, sunShown, altitude, rising: p > NOON + 0.5 || p < NOON,
        daylight: step(-18, 0, altitude),
        zenith: blend(at(ZENITH, altitude), NIGHT_ZENITH, night * 0.6),
        horizon: blend(at(HORIZON, altitude), NIGHT_HORIZON, night * 0.8),
        haze: blend(at(HORIZON, altitude), NIGHT_HAZE, night),
        sunGlow: at(SUN_GLOW, altitude),
        tint: blend(NIGHT_TINT, byDay, step(-10, 5, altitude)),
        stars: 1 - step(-14, -4, altitude),
    };
}

/** A word for a part of the day, for the settings slider. */
export function partName(part) {
    const sky = skyAt(part);
    if (sky.altitude > 28) return 'Midday';
    if (sky.altitude > 8) return sky.rising ? 'Morning' : 'Afternoon';
    if (sky.altitude > -9) return sky.rising ? 'Dawn' : 'Dusk';
    return 'Night';
}

// The sky without the sun's and the moon's discs, for any direction. The dome uses it, and so does the mist at the
// world's edge: the mist is the sky's own colour in every direction, so no line shows where the two meet.
const SKY_GLSL = `
    uniform vec3 zenith; uniform vec3 horizon; uniform vec3 sunGlow; uniform vec3 haze;
    uniform vec3 sunDir; uniform vec3 moonDir; uniform float daylight; uniform float sunHeight;
    vec3 skyBase(vec3 v) {
        float flatLen = length(v.xz);
        vec3 viewFlat = flatLen > 1e-4 ? vec3(v.x, 0.0, v.z) / flatLen : vec3(0.0);
        vec3 sunFlat = normalize(vec3(sunDir.x, 0.0, sunDir.z) + vec3(1e-5, 0.0, 0.0));
        // the horizon is brighter and warmer on the sun's side; straight up there is no side
        float facing = dot(viewFlat, sunFlat) * smoothstep(0.0, 0.35, flatLen);
        float sunSide = smoothstep(0.0, 1.0, (facing + 1.0) * 0.5);
        float upBlend = smoothstep(-0.1, 0.7, v.y);
        float height = clamp(sunHeight, 0.0, 1.0);
        vec3 darkSide = mix(zenith * mix(0.7, 1.0, smoothstep(0.0, 0.34, height)), horizon,
            smoothstep(0.0, 0.64, height));
        vec3 low = mix(zenith, mix(darkSide, horizon, sunSide), daylight);
        vec3 colour = mix(low, zenith, upBlend);
        // at and under the horizon the sky is the haze
        colour = mix(colour, haze, smoothstep(0.16, -0.01, v.y));
        // scattered sunlight; after sunset it stays at the horizon
        vec3 glowDir = normalize(vec3(sunDir.x, max(0.0, sunDir.y), sunDir.z));
        float s = max(dot(v, glowDir), 0.0);
        float s2 = s * s, s8 = s2 * s2 * s2 * s2, s32 = s8 * s8 * s8 * s8, s128 = s32 * s32 * s32 * s32;
        // (weaker than a real sky's: the disc sits low all day, and a white noon glow would hide it)
        float glowPower = mix(1.0, 0.45, smoothstep(0.1, 0.5, sunHeight));
        return colour + sunGlow * glowPower * (s128 * 0.3 + s32 * 0.2 + s8 * 0.12 + s2 * s * sqrt(s) * 0.07);
    }
`;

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

    const zenith = new THREE.Color();
    const horizon = new THREE.Color();
    const sunGlow = new THREE.Color();
    const haze = new THREE.Color();         // the mist at the world's edge, and the sky where it meets it
    const sunDir = new THREE.Vector3(0, 1, 0);
    const moonDir = new THREE.Vector3(0, -1, 0);
    const uniforms = {
        zenith: { value: zenith }, horizon: { value: horizon }, sunGlow: { value: sunGlow }, haze: { value: haze },
        sunDir: { value: sunDir }, moonDir: { value: moonDir }, daylight: { value: 1 }, sunHeight: { value: 1 },
    };
    const dome = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24), new THREE.ShaderMaterial({
        uniforms,
        vertexShader: 'varying vec3 dir; void main() { dir = position;'
            + ' gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
            ${SKY_GLSL}
            varying vec3 dir;
            void main() {
                vec3 v = normalize(dir);
                vec3 colour = skyBase(v);
                // the sun's disc, gone once it is under the horizon
                float sunUp = smoothstep(-0.07, -0.01, sunDir.y) * smoothstep(-0.09, 0.04, v.y + 0.08);
                colour += sunGlow * 1.2 * smoothstep(0.9991, 0.9995, dot(v, sunDir)) * sunUp;
                // the moon: a pale disc with a soft halo, only in the dark
                float m = max(dot(v, moonDir), 0.0);
                float moonUp = smoothstep(-0.07, -0.01, moonDir.y) * smoothstep(-0.09, 0.04, v.y + 0.08)
                    * (1.0 - daylight);
                float m64 = pow(m, 64.0);
                colour = mix(colour, vec3(0.86, 0.9, 1.0), smoothstep(0.9993, 0.9996, m) * moonUp);
                colour += vec3(0.25, 0.33, 0.55) * (m64 * m64 * 0.35 + m64 * 0.06) * moonUp;
                gl_FragColor = vec4(colour, 1.0);
            }`,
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

    const mist = new THREE.Mesh(mistGeometry(width, depth, ctx.seaLevel), new THREE.ShaderMaterial({
        uniforms,
        vertexShader: 'attribute vec4 color; varying float thick; varying vec3 at;'
            + ' void main() { thick = color.a; vec4 world = modelMatrix * vec4(position, 1.0); at = world.xyz;'
            + ' gl_Position = projectionMatrix * viewMatrix * world; }',
        fragmentShader: `
            ${SKY_GLSL}
            varying float thick; varying vec3 at;
            void main() { gl_FragColor = vec4(skyBase(normalize(at - cameraPosition)), thick); }`,
        transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    }));
    mist.material.polygonOffset = true;         // far away it must still win over the sea right under it
    mist.material.polygonOffsetFactor = -6;
    mist.material.polygonOffsetUnits = -12;
    mist.renderOrder = 5;
    mist.frustumCulled = false;
    scene.add(mist);
    scene.background = haze;
    scene.fog.color = haze;

    let cycle = true;
    let part = 0;               // the time of day, 0 to 1
    let last = null;
    let drawn = -1;

    function show() {
        const look = skyAt(part);
        tint.setRGB(...look.tint);
        zenith.setRGB(...look.zenith);
        horizon.setRGB(...look.horizon);
        sunGlow.setRGB(...look.sunGlow);
        haze.setRGB(...look.haze);
        sunDir.set(...look.sunShown);
        moonDir.set(-look.sunShown[0], -look.sunShown[1], -look.sunShown[2]);     // opposite the sun
        uniforms.sunHeight.value = look.sun[1];
        uniforms.daylight.value = look.daylight;
        ctx.night = 1 - look.daylight;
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
