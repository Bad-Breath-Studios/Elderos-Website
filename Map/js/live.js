// Animated objects, standing NPCs, and the objects a visitor can point at (bank booths, altars...). The last are
// drawn by the square's still piece already: their model here is never drawn, it only tells when the pointer is on
// one and gives the shape to light up.
// Animated objects and standing NPCs. Each type is loaded once (live/models/<key>.glb: one mesh per animation
// frame) and shared by everything of that type; frames step at the game's speed.
import * as THREE from '../vendor/three/three.module.min.js';
import { GLTFLoader } from '../vendor/three/GLTFLoader.js';

const TICK_MS = 20;            // one client tick, the unit of the frame lengths
const UNIT = 1 / 128;          // model positions are whole numbers of 1/128 tile
const NO_TEXTURE = -1;

/**
 * @param materialFor (textureId, isGround, lightBand) => material, shared with the still pieces
 * @returns {{ place(parent, list, isCurrent): Promise<Object3D[]>, remove(groups): void, update(nowMs): void }}
 */
export function createLive(base, version, materialFor) {
    const loader = new GLTFLoader();
    const models = new Map();          // key -> Promise<model | null>
    const playing = new Set();         // models with more than one frame and something placed
    const unseen = new THREE.MeshBasicMaterial({ visible: false });

    function load(key) {
        let promise = models.get(key);
        if (!promise) {
            promise = loader.loadAsync(`${base}live/models/${key}.glb?v=${version}`)
                .then((gltf) => ({ ...read(gltf), key }))
                .catch((error) => {
                    console.warn(`World map: live model ${key} failed to load`, error);
                    return null;
                });
            models.set(key, promise);
        }
        return promise;
    }

    function read(gltf) {
        const parts = new Map();       // texture id -> geometries by frame
        gltf.scene.traverse((node) => {
            if (!node.isMesh) return;
            const texture = node.userData.texture ?? NO_TEXTURE;
            if (!parts.has(texture)) parts.set(texture, []);
            parts.get(texture)[node.userData.frame ?? 0] = node.geometry;
        });
        const box = new THREE.Box3();  // of the first pose
        for (const frames of parts.values()) {
            const first = frames.find(Boolean);
            first.computeBoundingBox();
            box.union(first.boundingBox);
        }
        const height = box.max.y * UNIT;                // in tiles: where a name goes
        // where its middle stands, from the corner of its tile it is placed by, and how far it reaches from there
        const middle = { x: (box.min.x + box.max.x) / 2 * UNIT, z: (box.min.z + box.max.z) / 2 * UNIT };
        const girth = Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) / 2 * UNIT;
        const ticks = gltf.scene.userData.ticks ?? [1];
        const ends = [];
        let total = 0;
        for (const length of ticks) {
            total += length;
            ends.push(total);
        }
        return { parts: [...parts.entries()].map(([texture, frames]) => ({ texture, frames })),
            ends, total, height, middle, girth, frame: 0, meshes: new Set() };
    }

    function frameAt(model, nowMs) {
        const tick = Math.floor(nowMs / TICK_MS) % model.total;
        let frame = 0;
        while (model.ends[frame] <= tick) frame++;
        return frame;
    }

    return {
        /**
         * Adds everything in a square's list under `parent`. `isCurrent()` is asked after each model arrives, so
         * a square that was dropped meanwhile gets nothing. Resolves with the groups added.
         */
        async place(parent, list, isCurrent) {
            const groups = [];
            const keys = [...new Set(list.map((entry) => entry.model))];
            const loaded = new Map(await Promise.all(keys.map(async (key) => [key, await load(key)])));
            if (!isCurrent()) return groups;
            for (const entry of list) {
                const model = loaded.get(entry.model);
                if (!model) continue;
                const group = new THREE.Group();
                group.position.set(entry.x, entry.y, entry.z);
                group.scale.setScalar(UNIT);
                group.userData = { level: entry.level, model, name: entry.name ?? null, height: model.height,
                    npc: entry.model.startsWith('npc_'), yaw: entry.yaw ?? null };
                for (const part of model.parts) {
                    const frames = part.frames;
                    const mesh = new THREE.Mesh(frames[Math.min(model.frame, frames.length - 1)],
                        entry.still ? unseen : materialFor(part.texture, false, entry.level > 0 ? 1 : 0));
                    mesh.userData.frames = frames;
                    group.add(mesh);
                    model.meshes.add(mesh);
                }
                if (model.ends.length > 1) playing.add(model);
                parent.add(group);
                groups.push(group);
            }
            return groups;
        },

        /** Forgets the meshes of groups that were placed (their square was dropped). Models stay loaded. */
        remove(groups) {
            for (const group of groups) {
                const model = group.userData.model;
                for (const mesh of group.children) model.meshes.delete(mesh);
                if (model.meshes.size === 0) playing.delete(model);
            }
        },

        update(nowMs) {
            for (const model of playing) {
                const frame = frameAt(model, nowMs);
                if (frame === model.frame) continue;
                model.frame = frame;
                for (const mesh of model.meshes) {
                    const frames = mesh.userData.frames;
                    mesh.geometry = frames[Math.min(frame, frames.length - 1)];
                }
            }
        },
    };
}
