// Full-detail map pieces: loads the squares near the camera, drops them when far, shares one material per game
// texture, slides animated textures, and hides roofs and upper floors when the camera is close.
import * as THREE from '../vendor/three/three.module.min.js';
import { GLTFLoader } from '../vendor/three/GLTFLoader.js';
import { squareOrigin } from './world-data.js';
import { wanted, toDrop, squareKey, DEFAULT_SETTINGS } from './residency.js';
import { createLive } from './live.js';
import { lightBand } from './lightmap.js';

const CHECK_EVERY_MS = 150;
const LOADS_AT_ONCE = 2;
const ALPHA_CUT = 0.5;                 // texture pixels more see-through than this are not drawn, as in the game
const TICK_SECONDS = 0.6;
const TEXTURE_SIZE = 128;
const UPPER_HIDE_DISTANCE = 45;        // closer than this, roofs and upper floors are hidden
const NO_TEXTURE = -1;

/**
 * @param ctx the scene from createScene, with `farBySquare`
 * @param textureInfo textures.json: id -> { direction, speed }
 * @returns {{ update(nowMs: number): void, setUpperVisible(mode: 'auto'|'show'|'hide'): void, held(): string[] }}
 */
export function createNear(ctx, base, textureInfo, startSettings = DEFAULT_SETTINGS) {
    let settings = startSettings;
    const { world, scene, camera, controls, renderer } = ctx;
    const loader = new GLTFLoader();
    const imageLoader = new THREE.TextureLoader();
    const version = encodeURIComponent(world.version);
    const group = new THREE.Group();
    group.name = 'near';
    scene.add(group);

    // Ground shows its top only. Objects show both sides of every face, as the game and the map editor draw them.
    // One material per texture, side and light band (ground floor, floors above, or no lamp light for roofs).
    const materials = new Map();       // "<texture id>|<ground or object>|<band>" -> material
    const images = new Map();          // texture id -> texture
    const sliding = [];                // { texture, direction, speed }
    const pieces = new Map();          // key -> { square, object, upper: Object3D[] }
    const loading = new Set();
    let lastCheck = -Infinity;
    let upperMode = 'auto';
    let upperShown = true;

    function imageFor(id) {
        let texture = images.get(id);
        if (texture) return texture;
        texture = imageLoader.load(`${base}textures/${id}.png?v=${version}`);
        texture.flipY = false;                      // first picture row is v = 0, as the game uploads it
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.colorSpace = THREE.NoColorSpace;    // colours are shown as stored
        texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
        images.set(id, texture);
        const info = textureInfo?.[id];
        if (info && info.speed > 0) sliding.push({ texture, direction: info.direction, speed: info.speed });
        return texture;
    }

    function materialFor(id, ground, band = 0) {
        const key = `${id}|${ground ? 'ground' : 'object'}|${band}`;
        let material = materials.get(key);
        if (!material) {
            const side = ground ? THREE.FrontSide : THREE.DoubleSide;
            material = id === NO_TEXTURE
                ? new THREE.MeshBasicMaterial({ vertexColors: true, side })
                : new THREE.MeshBasicMaterial({ vertexColors: true, map: imageFor(id), alphaTest: ALPHA_CUT, side });
            material.color = ctx.tint;                  // the time of day
            ctx.lightMap?.apply(material, band);        // lamp light at night
            materials.set(key, material);
        }
        return material;
    }

    const live = createLive(base, version, materialFor);

    function install(square, gltf, liveList) {
        const origin = squareOrigin(world, square[0], square[1]);
        const object = gltf.scene;
        object.position.set(origin.x, 0, origin.z);
        const upper = [];
        object.traverse((node) => {
            if (!node.isMesh) return;
            const extras = node.userData || {};
            node.material = materialFor(extras.texture ?? NO_TEXTURE, extras.kind === 'ground',
                lightBand(extras.kind, extras.level ?? 0));
            if (extras.kind === 'roof' || extras.level > 0) {
                upper.push(node);
                node.visible = upperShown;
            }
        });
        group.add(object);
        const piece = { square, object, upper, liveGroups: [] };
        pieces.set(squareKey(square), piece);
        // animated objects and NPCs arrive after the still piece; the square is usable meanwhile
        const shown = settings.live === false ? [] : liveList;
        live.place(object, shown, () => pieces.get(squareKey(square)) === piece).then((groups) => {
            piece.liveGroups = groups;
            for (const liveGroup of groups) {
                if (liveGroup.userData.level > 0) {
                    upper.push(liveGroup);
                    liveGroup.visible = upperShown;
                }
            }
        });
        const far = ctx.farBySquare?.get(squareKey(square));
        if (far) far.visible = false;
        const mid = ctx.midBySquare?.get(squareKey(square));
        if (mid) mid.visible = false;
    }

    function drop(key) {
        const piece = pieces.get(key);
        if (!piece) return;
        group.remove(piece.object);
        live.remove(piece.liveGroups);
        for (const liveGroup of piece.liveGroups) piece.object.remove(liveGroup);   // their geometry is shared: kept
        piece.object.traverse((node) => { if (node.isMesh) node.geometry.dispose(); });   // materials are shared
        pieces.delete(key);
        const far = ctx.farBySquare?.get(key);
        if (far) far.visible = true;
        const mid = ctx.midBySquare?.get(key);
        if (mid) mid.visible = true;
    }

    async function load(square) {
        const key = squareKey(square);
        loading.add(key);
        try {
            const [gltf, liveList] = await Promise.all([
                loader.loadAsync(`${base}near/${key}.glb?v=${version}`),
                fetch(`${base}live/${key}.json?v=${version}`)
                    .then((response) => (response.ok ? response.json() : []))
                    .catch(() => []),      // without the list the square still shows, minus its moving things
            ]);
            // dropped from the wanted list while it loaded: keep it only if it is still in range
            const target = controls.target;
            const distance = camera.position.distanceTo(target);
            const stillWanted = wanted(world, target, distance, settings).some((s) => squareKey(s) === key);
            if (stillWanted) install(square, gltf, liveList);
            else gltf.scene.traverse((node) => { if (node.isMesh) node.geometry.dispose(); });
        } catch (error) {
            console.warn(`World map: detail of ${key} failed to load`, error);   // its far piece stays
        } finally {
            loading.delete(key);
        }
    }

    function applyUpper(distance) {
        const show = upperMode === 'show' || (upperMode === 'auto' && distance >= UPPER_HIDE_DISTANCE);
        if (show === upperShown) return;
        upperShown = show;
        for (const piece of pieces.values()) for (const node of piece.upper) node.visible = show;
    }

    function slide(nowMs) {
        const ticks = nowMs / 1000 / TICK_SECONDS;
        for (const entry of sliding) {
            const offset = (ticks * entry.speed / TEXTURE_SIZE) % 1;
            if (entry.direction === 1) entry.texture.offset.x = offset;
            else if (entry.direction === 2) entry.texture.offset.x = -offset;
            else if (entry.direction === 3) entry.texture.offset.y = -offset;
            else if (entry.direction === 4) entry.texture.offset.y = offset;
        }
    }

    return {
        update(nowMs) {
            slide(nowMs);
            live.update(nowMs);
            const target = controls.target;
            const distance = camera.position.distanceTo(target);
            applyUpper(distance);
            if (nowMs - lastCheck < CHECK_EVERY_MS) return;
            lastCheck = nowMs;
            const held = [...pieces.values()].map((piece) => piece.square);
            for (const key of toDrop(world, target, distance, held, settings)) drop(key);
            for (const square of wanted(world, target, distance, settings)) {
                if (loading.size >= LOADS_AT_ONCE) break;
                const key = squareKey(square);
                if (!pieces.has(key) && !loading.has(key)) load(square);
            }
        },
        setUpperVisible(mode) { upperMode = mode; },
        /** Whether roofs and upper floors are drawn right now. */
        upperShown() { return upperShown; },
        /** The drawn meshes of the still pieces (ground, walls, objects) held right now; hidden floors left out. */
        *stillMeshes() {
            function* drawn(node) {
                if (!node.visible || node.userData.model) return;       // a hidden floor, or a live thing
                if (node.isMesh) yield node;
                for (const child of node.children) yield* drawn(child);
            }
            for (const piece of pieces.values()) yield* drawn(piece.object);
        },
        /** Every animated object and NPC placed right now. */
        *liveGroups() {
            for (const piece of pieces.values()) yield* piece.liveGroups;
        },
        /** Changes how much is held (a detail level). Squares already shown are reloaded to match. */
        setSettings(next) {
            const liveChanged = (next.live === false) !== (settings.live === false);
            settings = next;
            if (liveChanged) for (const key of [...pieces.keys()]) drop(key);
            lastCheck = -Infinity;
        },
        held() { return [...pieces.keys()]; },
        busy() { return loading.size > 0; },
    };
}
