// The 3D scene of the world map: renderer, camera with its controls, the sea and the zoomed-out pieces.
import * as THREE from '../vendor/three/three.module.min.js';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import { GLTFLoader } from '../vendor/three/GLTFLoader.js';
import { squareOrigin, heightAt } from './world-data.js';

const SKY = 0x0b1a2a;
const SEA = 0x4f5a72;            // average colour of the baked sea
const SEA_DROP = 1;              // the plane sits under the baked sea, so the two never flicker
const SQUARE_TILES = 64;
const MAX_PIXEL_RATIO = 2;
const FIELD_OF_VIEW = 42;
const MIN_DISTANCE = 20;
const MIN_POLAR = THREE.MathUtils.degToRad(10);
const MAX_POLAR = THREE.MathUtils.degToRad(80);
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
    scene.background = new THREE.Color(SKY);
    scene.fog = new THREE.Fog(SKY, span * 1.6, span * 4);

    const sea = new THREE.Mesh(
        new THREE.PlaneGeometry(widthTiles + SEA_MARGIN, depthTiles + SEA_MARGIN),
        new THREE.MeshBasicMaterial({ color: world.seaColour ?? SEA }));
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

    // gliding: the camera eases to a new place, keeping the direction it looks from
    const GLIDE_MS = 1500;
    const LONG_JUMP = 260;          // tiles; further than this the camera rises on the way
    let glide = null;
    const offset = new THREE.Vector3();
    const ball = new THREE.Spherical();

    /**
     * Eases the camera to look at a world tile from `distance` tiles away. A drag or scroll stops it.
     * @param view optional { yaw, pitch } in degrees: yaw 0 looks north, 90 east; pitch is above the ground.
     *             Left out, the camera keeps the direction it looks from.
     */
    function glideTo(tileX, tileY, distance, view = null) {
        const to = new THREE.Vector3(tileX - world.originTile[0], heightAt(heights, world, tileX, tileY),
            world.originTile[1] - tileY);
        offset.copy(camera.position).sub(controls.target);
        ball.setFromVector3(offset);
        const travel = to.distanceTo(controls.target);
        const toRadius = THREE.MathUtils.clamp(distance, MIN_DISTANCE, span * 1.15);
        glide = {
            start: null, from: controls.target.clone(), to,     // timed from the first frame that draws it
            fromRadius: ball.radius, toRadius, phi: ball.phi, theta: ball.theta,
            toPhi: view?.pitch == null ? ball.phi
                : THREE.MathUtils.clamp(THREE.MathUtils.degToRad(90 - view.pitch), MIN_POLAR, MAX_POLAR),
            toTheta: view?.yaw == null ? ball.theta : nearestTurn(ball.theta, THREE.MathUtils.degToRad(-view.yaw)),
            rise: travel > LONG_JUMP ? Math.min(travel * 0.55, span * 0.5) : 0,
        };
    }

    /** The angle equal to `to` (a full turn apart at most) that is nearest to `from`, so the camera turns the short way. */
    function nearestTurn(from, to) {
        const full = Math.PI * 2;
        return from + ((((to - from) % full) + full + Math.PI) % full) - Math.PI;
    }

    function stepGlide(nowMs) {
        if (!glide) return;
        glide.start ??= nowMs;
        const t = Math.min(1, (nowMs - glide.start) / GLIDE_MS);
        const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        controls.target.lerpVectors(glide.from, glide.to, eased);
        const radius = THREE.MathUtils.lerp(glide.fromRadius, glide.toRadius, eased) + Math.sin(Math.PI * t) * glide.rise;
        ball.set(radius, THREE.MathUtils.lerp(glide.phi, glide.toPhi, eased),
            THREE.MathUtils.lerp(glide.theta, glide.toTheta, eased));
        camera.position.setFromSpherical(ball).add(controls.target);
        if (t >= 1) {
            glide = null;
            controls.dispatchEvent({ type: 'end' });
        }
    }
    controls.addEventListener('start', () => {
        glide = null;
        controls.autoRotate = false;
    });
    controls.autoRotateSpeed = 0.6;

    /** Turns slowly around what the camera looks at, until the visitor touches the view. */
    function setOrbit(on) { controls.autoRotate = on; }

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
        controls.update();
        for (const listener of frameListeners) listener(nowMs);
        renderer.render(scene, camera);
    }

    return {
        scene, camera, renderer, controls, world, heights, resize, lookAt, glideTo, setOrbit,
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
