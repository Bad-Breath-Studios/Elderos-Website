// The 3D scene of the world map: renderer, camera with its controls, the sea and the zoomed-out pieces.
import * as THREE from '../vendor/three/three.module.min.js';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import { GLTFLoader } from '../vendor/three/GLTFLoader.js';
import { squareOrigin, heightAt } from './world-data.js';

const SEA = 0x4f5a72;            // average colour of the baked sea
const SEA_DROP = 1;              // the plane sits under the baked sea, so the two never flicker
const SQUARE_TILES = 64;
const MAX_PIXEL_RATIO = 2;
const FIELD_OF_VIEW = 42;
const MIN_DISTANCE = 20;
const MIN_POLAR = THREE.MathUtils.degToRad(10);
const MAX_POLAR = THREE.MathUtils.degToRad(84);      // low enough to see the sun and the moon
const START_POLAR = THREE.MathUtils.degToRad(40);
const FETCHES_AT_ONCE = 8;
const ANISOTROPY = 4;
const SEA_MARGIN = 6000;

// The game's colours are shown exactly as stored: no conversion on the way in or out.
THREE.ColorManagement.enabled = false;

/** Tests whether this browser can draw 3D at all. */
export function canDraw3d() {
    try {
        const probe = document.createElement('canvas');
        return !!(probe.getContext('webgl2') || probe.getContext('webgl'));
    } catch {
        return false;
    }
}

/**
 * Sets up the scene for a loaded world.
 * @returns {{ scene, camera, renderer, controls, world, heights, resize(): void, start(): void, stop(): void }}
 */
export function createScene(canvas, world, heights, start = null) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

    const b = world.bounds;
    const widthTiles = (b.maxX - b.minX + 1) * SQUARE_TILES;
    const depthTiles = (b.maxY - b.minY + 1) * SQUARE_TILES;
    const span = Math.max(widthTiles, depthTiles);
    const centre = new THREE.Vector3(widthTiles / 2, 0, -depthTiles / 2);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x000000, span * 1.6, span * 4);      // the sky gives it its colour
    // everything on the map is multiplied by this one colour (the time of day); materials share the object
    const tint = new THREE.Color(1, 1, 1);
    const seaColour = new THREE.Color(world.seaColour ?? SEA);

    const sea = new THREE.Mesh(
        new THREE.PlaneGeometry(widthTiles + SEA_MARGIN, depthTiles + SEA_MARGIN),
        new THREE.MeshBasicMaterial({ color: seaColour.clone() }));
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(centre.x, (world.seaLevel ?? 0) - SEA_DROP, centre.z);
    scene.add(sea);

    const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 1, span * 6);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.screenSpacePanning = false;       // right-drag slides over the ground
    controls.zoomToCursor = true;
    controls.minDistance = MIN_DISTANCE;
    controls.maxDistance = span * 1.15;
    controls.minPolarAngle = MIN_POLAR;
    controls.maxPolarAngle = MAX_POLAR;

    // start: the whole island seen from the south
    const startDistance = span * 0.8;
    controls.target.copy(centre);
    camera.position.set(centre.x, Math.cos(START_POLAR) * startDistance, centre.z + Math.sin(START_POLAR) * startDistance);
    if (start) lookAt(start.tileX, start.tileY, start.distance);
    controls.update();

    // keep what the camera looks at inside the world and on the ground
    controls.addEventListener('change', () => {
        const t = controls.target;
        t.x = THREE.MathUtils.clamp(t.x, 0, widthTiles);
        t.z = THREE.MathUtils.clamp(t.z, -depthTiles, 0);
        t.y = heightAt(heights, world, t.x + world.originTile[0], world.originTile[1] - t.z);
    });

    /** Puts the camera over a world tile, looking north, keeping its tilt. */
    function lookAt(tileX, tileY, distance) {
        const x = tileX - world.originTile[0];
        const z = world.originTile[1] - tileY;
        const y = heightAt(heights, world, tileX, tileY);
        const d = THREE.MathUtils.clamp(distance, MIN_DISTANCE, span * 1.15);
        controls.target.set(x, y, z);
        camera.position.set(x, y + Math.cos(START_POLAR) * d, z + Math.sin(START_POLAR) * d);
    }

    // gliding: the camera flies to a new place in one easy movement, then (on a tour stop) keeps moving a little
    const LONG_JUMP = 80;           // tiles; further than this the camera rises on the way
    const SWAY = THREE.MathUtils.degToRad(14);      // how far a resting tour view swings to each side
    const SWAY_MS = 30000;          // one full swing there and back
    const ORBIT_PER_MS = THREE.MathUtils.degToRad(4) / 1000;
    const REST_RAMP_MS = 3500;      // the resting movement starts from standstill over this long
    const PUSH_IN = 0.07;           // a resting view creeps this much closer over PUSH_IN_MS
    const PUSH_IN_MS = 25000;
    let glide = null;
    let rest = null;
    const offset = new THREE.Vector3();
    const ball = new THREE.Spherical();
    const smooth = (t) => t * t * t * (t * (t * 6 - 15) + 10);      // starts and ends with no speed and no jolt

    /**
     * Flies the camera to look at a world tile from `distance` tiles away. A drag or scroll stops it.
     * @param view optional { yaw, pitch, rest }: yaw and pitch in degrees (yaw 0 looks north, 90 east; pitch is
     *             above the ground); left out, the camera keeps the direction it looks from. rest 'sway' or
     *             'orbit' keeps the camera moving slowly once it has arrived.
     */
    function glideTo(tileX, tileY, distance, view = null) {
        const to = new THREE.Vector3(tileX - world.originTile[0], heightAt(heights, world, tileX, tileY),
            world.originTile[1] - tileY);
        offset.copy(camera.position).sub(controls.target);
        ball.setFromVector3(offset);
        const travel = to.distanceTo(controls.target);
        const toRadius = THREE.MathUtils.clamp(distance, MIN_DISTANCE, span * 1.15);
        const toPhi = view?.pitch == null ? ball.phi
            : THREE.MathUtils.clamp(THREE.MathUtils.degToRad(90 - view.pitch), MIN_POLAR, MAX_POLAR);
        const toTheta = view?.yaw == null ? ball.theta : nearestTurn(ball.theta, THREE.MathUtils.degToRad(-view.yaw));
        const turn = THREE.MathUtils.radToDeg(Math.abs(toTheta - ball.theta));
        const zoom = Math.abs(Math.log(toRadius / ball.radius));
        rest = null;
        glide = {
            start: null, from: controls.target.clone(), to,     // timed from the first frame that draws it
            fromRadius: ball.radius, toRadius, phi: ball.phi, theta: ball.theta, toPhi, toTheta,
            rise: travel > LONG_JUMP ? Math.min((travel - LONG_JUMP) * 0.5, span * 0.45) : 0,
            // longer for a longer way, a bigger turn or a bigger change of zoom, so nothing ever whips round
            ms: THREE.MathUtils.clamp(1600 + travel * 3 + turn * 12 + zoom * 700, view ? 2600 : 1600, 7000),
            rest: view?.rest ?? null,
        };
    }

    /** The angle equal to `to` (a full turn apart at most) that is nearest to `from`, so the camera turns the short way. */
    function nearestTurn(from, to) {
        const full = Math.PI * 2;
        return from + ((((to - from) % full) + full + Math.PI) % full) - Math.PI;
    }

    function place(radius, phi, theta) {
        ball.set(radius, THREE.MathUtils.clamp(phi, MIN_POLAR, MAX_POLAR), theta);
        camera.position.setFromSpherical(ball).add(controls.target);
    }

    function stepGlide(nowMs) {
        if (!glide) return;
        glide.start ??= nowMs;
        const t = Math.min(1, (nowMs - glide.start) / glide.ms);
        const eased = smooth(t);
        const arc = Math.sin(Math.PI * eased);          // 0 at both ends, 1 half way
        controls.target.lerpVectors(glide.from, glide.to, eased);
        // zoom is eased in its logarithm, so going from far to near feels even all the way down
        const radius = Math.exp(THREE.MathUtils.lerp(Math.log(glide.fromRadius), Math.log(glide.toRadius), eased))
            + arc * glide.rise;
        // on a long flight the camera also looks down more while it is high
        const lookDown = arc * 0.3 * Math.min(1, glide.rise / 250);
        place(radius, THREE.MathUtils.lerp(glide.phi, glide.toPhi, eased) - lookDown,
            THREE.MathUtils.lerp(glide.theta, glide.toTheta, eased));
        if (t >= 1) {
            if (glide.rest) {
                rest = { mode: glide.rest, start: nowMs, radius: glide.toRadius, phi: glide.toPhi, theta: glide.toTheta };
            }
            glide = null;
            controls.dispatchEvent({ type: 'end' });
        }
    }

    /** A resting tour view: swings slowly from side to side (or all the way round) and creeps closer. */
    function stepRest(nowMs) {
        if (!rest) return;
        const ms = nowMs - rest.start;
        const ramp = smooth(Math.min(1, ms / REST_RAMP_MS));
        const theta = rest.mode === 'orbit'
            ? rest.theta + ORBIT_PER_MS * (ms - REST_RAMP_MS * 0.5 * Math.min(1, ms / REST_RAMP_MS)) * ramp
            : rest.theta + SWAY * Math.sin((ms / SWAY_MS) * Math.PI * 2) * ramp;
        const closer = 1 - PUSH_IN * smooth(Math.min(1, ms / PUSH_IN_MS));
        place(rest.radius * closer, rest.phi, theta);
    }
    controls.addEventListener('start', () => {
        glide = null;
        rest = null;
    });

    /** Ends the slow movement of a resting tour view. */
    function stopRest() { rest = null; }

    function resize() {
        const box = canvas.parentElement.getBoundingClientRect();
        const w = Math.max(1, Math.round(box.width));
        const h = Math.max(1, Math.round(box.height));
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
    }

    const frameListeners = [];
    function frame() {
        const nowMs = performance.now();    // one clock for everything that moves
        stepGlide(nowMs);
        stepRest(nowMs);
        controls.update();
        for (const listener of frameListeners) listener(nowMs);
        renderer.render(scene, camera);
    }

    return {
        scene, camera, renderer, controls, world, heights, resize, lookAt, glideTo, stopRest, tint, sea, seaColour, seaLevel: world.seaLevel ?? 0,
        size: { width: widthTiles, depth: depthTiles, span },
        farBySquare: new Map(),
        onFrame(listener) { frameListeners.push(listener); },
        start() { resize(); renderer.setAnimationLoop(frame); },
        stop() { renderer.setAnimationLoop(null); },
    };
}

/**
 * Loads the zoomed-out piece of every square and puts it in place.
 * @param onProgress called with (done, total) after each piece
 * @returns {Promise<{ loaded: number, failed: number }>}
 */
export async function addFarPieces(ctx, base, onProgress) {
    const { world, scene, renderer } = ctx;
    const loader = new GLTFLoader();
    const far = new THREE.Group();
    far.name = 'far';
    scene.add(far);

    const queue = world.squares.slice();
    const total = queue.length;
    let done = 0, failed = 0;
    const version = encodeURIComponent(world.version);
    const anisotropy = Math.min(ANISOTROPY, renderer.capabilities.getMaxAnisotropy());

    async function worker() {
        while (queue.length) {
            const [sx, sy] = queue.shift();
            try {
                const gltf = await loader.loadAsync(`${base}far/${sx}_${sy}.glb?v=${version}`);
                const origin = squareOrigin(world, sx, sy);
                gltf.scene.position.set(origin.x, 0, origin.z);
                gltf.scene.traverse((node) => {
                    if (node.isMesh) node.material.color = ctx.tint;
                    gltf.scene.userData.lampLight ??= { value: 0 };
                    if (node.isMesh) ctx.lightMap?.apply(node.material, 0, gltf.scene.userData.lampLight);
                    if (!node.isMesh || !node.material.map) return;
                    node.material.map.anisotropy = anisotropy;
                    node.material.map.colorSpace = THREE.NoColorSpace;
                });
                far.add(gltf.scene);
                ctx.farBySquare.set(`${sx}_${sy}`, gltf.scene);
            } catch (error) {
                failed++;
                console.warn(`World map: piece ${sx}_${sy} failed to load`, error);
            }
            onProgress?.(++done, total);
        }
    }
    await Promise.all(Array.from({ length: FETCHES_AT_ONCE }, worker));
    return { loaded: total - failed, failed };
}
