// Lights at night: every torch, lamp and fire of the world (lights.json, from the HD plugin's light list and
// Elderos' own) gets a soft glow in the air, drawn in one go for the whole world, fading in as the sky gets dark.
// The light they throw on the ground and the walls is lightmap.js.
import * as THREE from '../vendor/three/three.module.min.js';
import { squareOrigin } from './world-data.js';

const FLOATS = 10;      // x, ground, z, height, reach, red, green, blue, strength, kind (0 still, 1 flicker, 2 pulse),
                        // then the level, 0 when left out

/** All lights of the world as flat lists in world positions. `squares`: "x_y" -> [[...FLOATS], ...]. */
export function flattenLights(world, squares) {
    const out = { count: 0, place: [], reach: [], colour: [], kind: [], level: [], square: [] };
    for (const [key, list] of Object.entries(squares || {})) {
        const [sx, sy] = key.split('_').map(Number);
        if (!Number.isFinite(sx) || !Number.isFinite(sy) || !Array.isArray(list)) continue;
        const origin = squareOrigin(world, sx, sy);
        for (const light of list) {
            if (!Array.isArray(light) || light.length < FLOATS) continue;
            const [x, ground, z, height, reach, r, g, b, strength, kind] = light;
            const power = Math.min(1, 0.45 + strength * 0.5);
            out.place.push(origin.x + x, ground, origin.z + z, height);
            out.reach.push(reach);
            out.colour.push(r * power, g * power, b * power);
            out.level.push(light[10] ?? 0);
            out.square.push(key);
            out.kind.push(kind, (out.count * 0.61803) % 1);       // kind and a phase, so lights do not flicker in step
            out.count++;
        }
    }
    return out;
}

// how a light wavers: flicker is quick and irregular, pulse slow and even
const WAVER = `
    float waver(vec2 kind, float time) {
        float phase = kind.y * 6.2832;
        if (kind.x > 1.5) return 0.8 + 0.2 * sin(time * 1.6 + phase);
        if (kind.x > 0.5) return 0.86 + 0.09 * sin(time * 9.0 + phase) + 0.05 * sin(time * 23.0 + phase * 3.0);
        return 1.0;
    }`;

/**
 * @param ctx the scene; reads ctx.night (0 by day, 1 in deep night), set by the sky
 * @returns {{ update(nowMs): void, setShown(on): void, count: number }}
 */
export function createLights(ctx, squares) {
    const lights = flattenLights(ctx.world, squares);
    const uniforms = { night: { value: 0 }, time: { value: 0 }, scale: { value: 1 }, upper: { value: 1 } };
    const group = new THREE.Group();
    group.name = 'lights';
    group.visible = false;
    ctx.scene.add(group);
    if (lights.count === 0) return { update() {}, setShown() {}, count: 0 };

    const place = new THREE.Float32BufferAttribute(lights.place, 4);
    const colour = new THREE.Float32BufferAttribute(lights.colour, 3);
    const kind = new THREE.Float32BufferAttribute(lights.kind, 2);

    // the glow in the air: a point that always faces the camera
    const glowGeometry = new THREE.BufferGeometry();
    glowGeometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(lights.count * 3), 3));
    glowGeometry.setAttribute('place', place);
    glowGeometry.setAttribute('colour', colour);
    glowGeometry.setAttribute('kind', kind);
    // 1 where the square's buildings are drawn, 0 where only its flat far picture is: there the light is not
    // shown, or it would hang in the air with no lamp post or window around it
    const raised = new THREE.Float32BufferAttribute(new Float32Array(lights.count), 1);
    glowGeometry.setAttribute('raised', raised);
    glowGeometry.setAttribute('level', new THREE.Float32BufferAttribute(lights.level, 1));
    const glow = new THREE.Points(glowGeometry, new THREE.ShaderMaterial({
        uniforms,
        vertexShader: `
            attribute vec4 place; attribute vec3 colour; attribute vec2 kind; attribute float level; attribute float raised;
            uniform float night; uniform float time; uniform float scale; uniform float upper;
            varying vec3 tone;
            ${WAVER}
            void main() {
                vec4 seen = modelViewMatrix * vec4(place.x, place.y + mix(1.0, place.w, raised), place.z, 1.0);
                gl_Position = projectionMatrix * seen;
                // about 2.4 tiles wide; from far away it never shrinks under a few pixels, so towns twinkle
                gl_PointSize = clamp(2.4 * scale / max(-seen.z, 1.0), mix(2.0, 3.0, raised), 90.0);
                // a light on a floor that is hidden right now is hidden with it
                tone = colour * night * waver(kind, time) * (level > 0.5 ? upper : 1.0) * raised;
            }`,
        fragmentShader: `
            varying vec3 tone;
            void main() {
                float d = length(gl_PointCoord - 0.5) * 2.0;
                float core = smoothstep(0.35, 0.0, d);
                float halo = pow(max(1.0 - d, 0.0), 2.0);
                gl_FragColor = vec4(tone * (core * 1.0 + halo * 0.7), 1.0);
            }`,
        blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false,
    }));
    glow.frustumCulled = false;
    glow.renderOrder = 7;
    group.add(glow);

    let shown = true;
    let lastRaise = -Infinity;
    function raise() {
        const held = new Set(ctx.near?.held() ?? []);
        let changed = false;
        for (let i = 0; i < lights.count; i++) {
            const key = lights.square[i];
            const value = held.has(key) || ctx.midBySquare?.has(key) ? 1 : 0;
            if (raised.array[i] !== value) { raised.array[i] = value; changed = true; }
        }
        if (changed) raised.needsUpdate = true;
    }
    return {
        count: lights.count,
        update(nowMs) {
            const night = shown ? (ctx.night ?? 0) : 0;
            group.visible = night > 0.02;
            if (!group.visible) return;
            uniforms.night.value = night;
            if (nowMs - lastRaise > 250) { lastRaise = nowMs; raise(); }
            uniforms.upper.value = ctx.near && !ctx.near.upperShown() ? 0 : 1;
            uniforms.time.value = (nowMs / 1000) % 1000;
            // pixels one tile covers at distance 1: turns a size in tiles into a point size
            const height = ctx.renderer.domElement.height;
            uniforms.scale.value = height / (2 * Math.tan(THREE.MathUtils.degToRad(ctx.camera.fov) / 2));
        },
        setShown(on) { shown = on; },
    };
}
