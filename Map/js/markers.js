// Marker icons and place names drawn over the 3D view. Each is a page element moved to where its place is on
// screen; which kinds show depends on how far out the camera is and on the filter switches.
import * as THREE from '../vendor/three/three.module.min.js';
import { heightAt } from './world-data.js';

/** Kind -> word shown, and the furthest camera distance (tiles) at which it shows. In filter-list order. */
export const KINDS = {
    kingdom: { label: 'Kingdoms', one: 'Kingdom', within: Infinity, name: true },
    town: { label: 'Towns', one: 'Town', within: 1400, name: true },
    island: { label: 'Islands', one: 'Island', within: 1400, name: true },
    place: { label: 'Places', one: 'Place', within: 420, name: true },
    minigame: { label: 'Minigames', one: 'Minigame', within: 420 },
    bell: { label: 'Travel bells', one: 'Travel bell', within: 420 },
    bank: { label: 'Banks', one: 'Bank', within: 300 },
    shop: { label: 'Shops', one: 'Shop', within: 200 },
    slayer: { label: 'Slayer masters', one: 'Slayer master', within: 300 },
    altar: { label: 'Altars', one: 'Altar', within: 200 },
    furnace: { label: 'Furnaces', one: 'Furnace', within: 200 },
    anvil: { label: 'Anvils', one: 'Anvil', within: 200 },
    range: { label: 'Cooking ranges', one: 'Cooking range', within: 200 },
    farming: { label: 'Farming patches', one: 'Farming patch', within: 200 },
};
/** Kingdom names give way to town and place names once the camera is this close. */
const KINGDOM_BEYOND = 380;
const LIFT = 2.5;              // tiles above the ground, so an icon floats over what it marks
const EDGE = 0.98;             // icons past this share of the screen are hidden

export function kindLabels() {
    return Object.fromEntries(Object.entries(KINDS).map(([kind, info]) => [kind, info.one]));
}

/**
 * @param onPick called with a marker when its icon is clicked
 * @returns {{ update(): void, setKindShown(kind, shown): void, kindsPresent(): string[] }}
 */
export function createMarkers(ctx, container, markers, onPick) {
    const { camera, controls, world, heights } = ctx;
    const hidden = new Set();
    const point = new THREE.Vector3();
    const items = [];
    for (const marker of markers) {
        const kind = KINDS[marker.type];
        if (!kind) continue;
        const element = document.createElement('button');
        element.type = 'button';
        element.className = `map-marker map-marker--${marker.type}${kind.name ? ' map-marker--name' : ''}`;
        element.title = kind.name ? marker.name : `${marker.name}`;
        if (kind.name) {
            element.textContent = marker.name;
        } else {
            const dot = document.createElement('span');
            dot.className = 'map-marker-dot';
            const text = document.createElement('span');
            text.className = 'map-marker-text';
            text.textContent = marker.name;
            element.append(dot, text);
        }
        element.hidden = true;
        element.addEventListener('click', () => onPick(marker));
        container.append(element);
        items.push({
            marker, kind, element, shown: false,
            x: marker.tile[0] - world.originTile[0],
            y: heightAt(heights, world, marker.tile[0], marker.tile[1]) + LIFT,
            z: world.originTile[1] - marker.tile[1],
        });
    }

    return {
        update() {
            const distance = camera.position.distanceTo(controls.target);
            const width = container.clientWidth;
            const height = container.clientHeight;
            container.classList.toggle('map-markers--close', distance < 90);
            for (const item of items) {
                let show = !hidden.has(item.marker.type) && distance <= item.kind.within
                    && !(item.marker.type === 'kingdom' && distance < KINGDOM_BEYOND);
                if (show) {
                    point.set(item.x, item.y, item.z).project(camera);
                    show = point.z < 1 && Math.abs(point.x) < EDGE && Math.abs(point.y) < EDGE;
                    if (show) {
                        const px = Math.round((point.x * 0.5 + 0.5) * width);
                        const py = Math.round((-point.y * 0.5 + 0.5) * height);
                        item.element.style.transform = `translate(${px}px, ${py}px) translate(-50%, -50%)`;
                    }
                }
                if (show !== item.shown) {
                    item.shown = show;
                    item.element.hidden = !show;
                }
            }
        },
        /** Shows or hides every icon marker (banks, shops, ...). */
        setIconsShown(shown) { this.setGroupShown(false, shown); },
        /** Shows or hides the names of kingdoms, towns and places. */
        setNamesShown(shown) { this.setGroupShown(true, shown); },
        setGroupShown(names, shown) {
            for (const kind of Object.keys(KINDS)) {
                if (!!KINDS[kind].name !== names) continue;
                if (shown) hidden.delete(kind);
                else hidden.add(kind);
            }
        },
        setKindShown(kind, shown) {
            if (shown) hidden.delete(kind);
            else hidden.add(kind);
        },
        /** Kinds that have at least one marker, in filter-list order. */
        kindsPresent() {
            const present = new Set(items.map((item) => item.marker.type));
            return Object.keys(KINDS).filter((kind) => present.has(kind));
        },
    };
}
