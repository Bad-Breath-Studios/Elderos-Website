// Middle-distance pieces: the simplified walls, roofs, trees and other tall things of the squares around what the
// camera looks at, drawn on top of the flat far pieces so towns keep their outline when zoomed out.
import * as THREE from '../vendor/three/three.module.min.js';
import { GLTFLoader } from '../vendor/three/GLTFLoader.js';
import { squareOrigin } from './world-data.js';
import { wanted, toDrop, squareKey } from './residency.js';

const CHECK_EVERY_MS = 200;
const LOADS_AT_ONCE = 4;
const MAX_DISTANCE = 1300;      // further out than this, nothing is held
const MIN_RADIUS = 170;
const MAX_RADIUS = 800;

/** How far around the target squares are wanted, for a camera distance. */
export function midSettings(distance, maxHeld) {
    const loadRadius = Math.max(MIN_RADIUS, Math.min(MAX_RADIUS, distance * 0.75));
    return { nearDistance: MAX_DISTANCE, loadRadius, keepRadius: loadRadius * 1.4, maxHeld, leaveFactor: 1.1 };
}

/**
 * @param ctx the scene; gets `midBySquare` (key -> object), which the near pieces hide while they show
 * @returns {{ update(nowMs): void, setMaxHeld(count): void }}
 */
export function createMid(ctx, base, startMaxHeld) {
    const { world, scene, camera, controls } = ctx;
    const loader = new GLTFLoader();
    const version = encodeURIComponent(world.version);
    const group = new THREE.Group();
    group.name = 'mid';
    scene.add(group);
    const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    material.color = ctx.tint;      // the time of day
    ctx.lightMap?.apply(material, 0);
    const pieces = new Map();       // key -> { square, object }
    const loading = new Set();
    const missing = new Set();      // squares with no mid piece (open sea, empty land)
    let maxHeld = startMaxHeld;
    let lastCheck = -Infinity;
    ctx.midBySquare = new Map();

    function drop(key) {
        const piece = pieces.get(key);
        if (!piece) return;
        group.remove(piece.object);
        piece.object.traverse((node) => { if (node.isMesh) node.geometry.dispose(); });
        pieces.delete(key);
        ctx.midBySquare.delete(key);
    }

    async function load(square) {
        const key = squareKey(square);
        loading.add(key);
        try {
            const gltf = await loader.loadAsync(`${base}mid/${key}.glb?v=${version}`);
            const origin = squareOrigin(world, square[0], square[1]);
            gltf.scene.position.set(origin.x, 0, origin.z);
            gltf.scene.traverse((node) => { if (node.isMesh) node.material = material; });
            gltf.scene.visible = !ctx.near?.held().includes(key);
            group.add(gltf.scene);
            pieces.set(key, { square, object: gltf.scene });
            ctx.midBySquare.set(key, gltf.scene);
        } catch {
            missing.add(key);       // most often a square with nothing tall on it: not asked for again
        } finally {
            loading.delete(key);
        }
    }

    return {
        update(nowMs) {
            if (nowMs - lastCheck < CHECK_EVERY_MS) return;
            lastCheck = nowMs;
            const target = controls.target;
            const distance = camera.position.distanceTo(target);
            const settings = midSettings(distance, maxHeld);
            const held = [...pieces.values()].map((piece) => piece.square);
            for (const key of toDrop(world, target, distance, held, settings)) drop(key);
            if (maxHeld === 0) return;
            for (const square of wanted(world, target, distance, settings)) {
                if (loading.size >= LOADS_AT_ONCE) break;
                const key = squareKey(square);
                if (!pieces.has(key) && !loading.has(key) && !missing.has(key)) load(square);
            }
        },
        setMaxHeld(count) {
            maxHeld = count;
            lastCheck = -Infinity;
        },
    };
}
