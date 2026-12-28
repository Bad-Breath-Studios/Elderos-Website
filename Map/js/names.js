// Names over the heads of nearby NPCs, as in the game. Drawn as page text placed over the 3D view; only when the
// camera is close, and only for the nearest few.
import * as THREE from '../vendor/three/three.module.min.js';

const SHOW_WITHIN = 75;         // camera distance, tiles
const REACH = 42;               // from what the camera looks at
const MOST = 36;
const PICK_EVERY_MS = 250;

/**
 * @param near from createNear (liveGroups(): the placed animated objects and NPCs)
 * @returns {{ update(nowMs): void, setShown(on): void }}
 */
export function createNames(ctx, container, near) {
    const { camera, controls, renderer } = ctx;
    const pool = [];
    const point = new THREE.Vector3();
    let shown = true;
    let picked = [];
    let lastPick = -Infinity;

    function label(i) {
        while (pool.length <= i) {
            const element = document.createElement('span');
            element.className = 'map-npc-name';
            element.hidden = true;
            container.append(element);
            pool.push(element);
        }
        return pool[i];
    }

    function pick() {
        const target = controls.target;
        const found = [];
        for (const group of near.liveGroups()) {
            const name = group.userData.name;
            if (!name || !group.userData.npc || !group.visible) continue;
            group.getWorldPosition(point);
            const distance = Math.hypot(point.x - target.x, point.z - target.z);
            if (distance <= REACH) found.push({ group, distance });
        }
        found.sort((a, b) => a.distance - b.distance);
        picked = found.slice(0, MOST).map((entry) => entry.group);
    }

    return {
        update(nowMs) {
            const close = shown && camera.position.distanceTo(controls.target) <= SHOW_WITHIN;
            if (!close) {
                if (picked.length) {
                    picked = [];
                    for (const element of pool) element.hidden = true;
                }
                return;
            }
            if (nowMs - lastPick >= PICK_EVERY_MS) {
                lastPick = nowMs;
                pick();
            }
            const width = renderer.domElement.clientWidth, height = renderer.domElement.clientHeight;
            let used = 0;
            for (const group of picked) {
                if (!group.parent) continue;        // its square was dropped since the last pick
                group.getWorldPosition(point);
                point.x += group.userData.model.middle.x;
                point.z += group.userData.model.middle.z;
                point.y += group.userData.height + 0.25;
                point.project(camera);
                if (point.z > 1 || Math.abs(point.x) > 1.05 || Math.abs(point.y) > 1.05) continue;
                const element = label(used++);
                if (element.textContent !== group.userData.name) element.textContent = group.userData.name;
                element.style.transform = `translate(${((point.x + 1) / 2) * width}px, ${((1 - point.y) / 2) * height}px)`
                    + ' translate(-50%, -100%)';
                element.hidden = false;
            }
            for (let i = used; i < pool.length; i++) pool[i].hidden = true;
        },
        setShown(on) { shown = on; },
    };
}
