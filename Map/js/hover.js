// Pointing at an NPC or at an object with a use (a bank booth, an altar...) lights it up and shows its name; a click
// flies the camera in close, to its front. On a touch screen the first tap does the pointing and a second tap on
// the same thing flies in.
import * as THREE from '../vendor/three/three.module.min.js';

const WITHIN = 110;             // tiles from the camera: further NPCs are too small to point at
const REACH = 1.2;              // tiles around an NPC's middle line worth a closer look
const NEAR_MISS = 0.006;        // a pointer this close to the middle line (per tile of distance, about 6 pixels)
                                // counts even when it slips between an NPC's arms and legs
const CLICK_SLACK = 5;          // pixels the pointer may move between press and release and still be a click
const ZOOM_DISTANCE = 8;        // tiles, the close-up; more for tall things (ZOOM_PER_HEIGHT times their height)
const ZOOM_PER_HEIGHT = 4;
const ZOOM_PITCH = 40;          // degrees above the ground: steep enough to look over the walls of a room
const COVER_SLACK = 0.45;        // tiles: a thing counts as covered when something is drawn this much nearer
const GROW_MS = 220;            // the glow swells in over this long
const GLOW = 0xffc94a;

/**
 * The camera direction (degrees, 0 looks north, 90 east) that shows an NPC from the front. The way it faces is the
 * last part of its model's name, "npc_<id>_<0 south | 1 west | 2 north | 3 east>". Null when the name tells nothing.
 */
export function frontYaw(modelKey) {
    const m = /^npc_\d+_([0-3])$/.exec(modelKey || '');
    return m ? Number(m[1]) * 90 : null;
}

/**
 * The standing things a ray passes close to: those whose upright middle line (feet to head) comes within `girth`
 * of the ray, the closest pass first. Pure.
 * @param origin, direction the ray ({x, y, z}; direction of length 1)
 * @param things [{ x, y, z, height, girth? }]: where its middle stands, its height, and how far it reaches
 *               sideways from its middle, in tiles
 * @returns [{ index, gap, along }]: gap = how far the ray misses the middle line, along = distance down the ray
 */
export function nearRay(origin, direction, things, within = WITHIN, girth = REACH) {
    const found = [];
    for (let index = 0; index < things.length; index++) {
        const thing = things[index];
        // closest approach of the ray to the segment from the feet straight up to the head
        const wx = origin.x - thing.x, wy = origin.y - thing.y, wz = origin.z - thing.z;
        const b = direction.y;                              // ray direction . up
        const d = direction.x * wx + direction.y * wy + direction.z * wz;
        const span = 1 - b * b;
        let up = span > 1e-6 ? (wy - b * d) / span : 0;     // how far up the segment
        up = Math.min(Math.max(up, 0), Math.max(thing.height, 0.5));
        const along = up * b - d;                           // how far along the ray
        if (along <= 0 || along > within) continue;
        const gap = Math.hypot(wx + direction.x * along, wy + direction.y * along - up, wz + direction.z * along);
        if (gap <= girth + (thing.girth ?? 0)) found.push({ index, gap, along });
    }
    return found.sort((one, other) => one.gap - other.gap);
}

/**
 * @param near from createNear (liveGroups(): the placed NPCs and animated objects)
 * @param onZoom called with { name, npc } when the camera flies in on an NPC (npc true) or an object
 * @returns {{ update(nowMs): void }}
 */
export function createHover(ctx, container, near, onZoom) {
    const { camera, renderer, world } = ctx;
    const canvas = renderer.domElement;
    const caster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const point = new THREE.Vector3();
    const ball = new THREE.Sphere();
    const hits = [];
    const fill = new THREE.MeshBasicMaterial({ color: GLOW, transparent: true, opacity: 0.3,
        blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
        polygonOffsetUnits: -2 });
    const rim = new THREE.MeshBasicMaterial({ color: GLOW, side: THREE.BackSide, transparent: true, opacity: 0.85,
        depthWrite: false });
    const tag = document.createElement('span');
    tag.className = 'map-npc-name map-npc-name--pointed';
    tag.hidden = true;
    container.append(tag);

    let moved = null;           // { x, y } of a pointer move not looked at yet
    let lit = null;             // { group, glow, since }
    let press = null;

    /** Sets `point` to where the thing's middle stands (it is placed by the corner of its tile). */
    function middleOf(group) {
        group.getWorldPosition(point);
        point.x += group.userData.model.middle.x;
        point.z += group.userData.model.middle.z;
    }

    function find(clientX, clientY) {
        const box = canvas.getBoundingClientRect();
        pointer.set(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2);
        caster.setFromCamera(pointer, camera);
        const groups = [], things = [];
        for (const group of near.liveGroups()) {
            if (!group.userData.name || !group.visible) continue;
            middleOf(group);
            groups.push(group);
            things.push({ x: point.x, y: point.y, z: point.z, height: group.userData.height,
                girth: group.userData.model.girth });
        }
        // the body under the pointer wins, the nearest when several stand behind each other
        let best = null, bestAt = Infinity;
        const close = nearRay(caster.ray.origin, caster.ray.direction, things);
        for (const { index } of close) {
            const bodies = groups[index].children.filter((mesh) => mesh.userData.frames);
            const hit = caster.intersectObjects(bodies, false)[0];
            if (hit && hit.distance < bestAt) {
                best = groups[index];
                bestAt = hit.distance;
            }
        }
        if (!best && close.length && close[0].gap <= close[0].along * NEAR_MISS) {
            best = groups[close[0].index];
            bestAt = close[0].along;
        }
        return best && !covered(bestAt) ? best : null;
    }

    /** True when a wall, roof, hill or other drawn thing stands between the camera and what the ray found. */
    function covered(distance) {
        const reach = distance - COVER_SLACK;
        if (reach <= 0) return false;
        const far = caster.far;
        caster.far = reach;
        let hit = false;
        for (const mesh of near.stillMeshes()) {
            if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
            ball.copy(mesh.geometry.boundingSphere).applyMatrix4(mesh.matrixWorld);
            if (ball.center.distanceTo(caster.ray.origin) - ball.radius > reach || !caster.ray.intersectsSphere(ball)) continue;
            hits.length = 0;
            mesh.raycast(caster, hits);
            if (hits.length) {
                hit = true;
                break;
            }
        }
        caster.far = far;
        return hit;
    }

    function light(group, nowMs) {
        if (lit?.group === group) return;
        if (lit) lit.group.remove(lit.glow);
        lit = null;
        tag.hidden = true;
        canvas.style.cursor = group ? 'pointer' : '';
        if (!group) return;
        const glow = new THREE.Group();
        for (const mesh of [...group.children]) {
            const inner = new THREE.Mesh(mesh.geometry, fill);
            const outer = new THREE.Mesh(mesh.geometry, rim);
            inner.userData.of = outer.userData.of = mesh;
            inner.renderOrder = 2;
            outer.renderOrder = 1;
            outer.userData.rim = true;
            glow.add(outer, inner);
        }
        group.add(glow);
        tag.textContent = group.userData.name;
        lit = { group, glow, since: nowMs };
    }

    canvas.addEventListener('pointermove', (event) => {
        if (event.pointerType === 'mouse' && event.buttons === 0) moved = { x: event.clientX, y: event.clientY };
    });
    canvas.addEventListener('pointerleave', () => {
        moved = null;
        light(null, 0);
    });
    canvas.addEventListener('pointerdown', (event) => {
        press = { x: event.clientX, y: event.clientY };
    });
    canvas.addEventListener('pointerup', (event) => {
        const click = press && Math.hypot(event.clientX - press.x, event.clientY - press.y) <= CLICK_SLACK;
        press = null;
        if (!click || event.button !== 0) return;
        const group = find(event.clientX, event.clientY);
        const already = lit?.group === group;
        light(group, performance.now());
        // a mouse was already pointing at it; a finger points with its first tap and flies in with its second
        if (!group || (event.pointerType !== 'mouse' && !already)) return;
        middleOf(group);
        const { name, npc, yaw, height, model } = group.userData;
        ctx.glideTo(point.x + world.originTile[0], world.originTile[1] - point.z,
            Math.max(ZOOM_DISTANCE, height * ZOOM_PER_HEIGHT),
            { pitch: ZOOM_PITCH, yaw: yaw ?? frontYaw(model.key), rest: 'sway' });
        onZoom({ name, npc });
    });

    return {
        update(nowMs) {
            if (moved) {
                light(find(moved.x, moved.y), nowMs);
                moved = null;
            }
            if (!lit) return;
            const { group, glow } = lit;
            if (!group.parent || !group.visible) return light(null, nowMs);     // its square or floor went away
            const grown = Math.min((nowMs - lit.since) / GROW_MS, 1);
            const pulse = 0.5 + 0.5 * Math.sin((nowMs - lit.since) / 240);
            fill.opacity = grown * (0.3 + 0.3 * pulse);
            rim.opacity = grown * (0.55 + 0.35 * pulse);
            const swell = 1 + grown * (0.07 + 0.04 * pulse);
            for (const mesh of glow.children) {
                mesh.geometry = mesh.userData.of.geometry;      // follow the animation
                if (mesh.userData.rim) mesh.scale.set(swell, 1 + (swell - 1) * 0.5, swell);
            }
            middleOf(group);
            point.y += group.userData.height + 0.3;
            point.project(camera);
            tag.style.transform = `translate(${((point.x + 1) / 2) * canvas.clientWidth}px, `
                + `${((1 - point.y) / 2) * canvas.clientHeight}px) translate(-50%, -100%)`;
            tag.hidden = point.z > 1;
        },
    };
}
