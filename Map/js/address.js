// The page address names where the camera looks: "#<tile x>,<tile y>,<distance>" or "#<marker id>". Pure.
import { parseStart } from './world-data.js';

/** How far the camera stands from a marker of each kind when jumping to it, in tiles. */
export const VIEW_DISTANCE = { kingdom: 520, town: 200, island: 240, place: 90 };
export const DEFAULT_VIEW_DISTANCE = 38;

export function viewDistance(marker) {
    return VIEW_DISTANCE[marker.type] ?? DEFAULT_VIEW_DISTANCE;
}

export function formatAddress(tileX, tileY, distance) {
    return `#${Math.round(tileX)},${Math.round(tileY)},${Math.round(distance)}`;
}

/**
 * Where an address points: { tileX, tileY, distance, marker? }, or null when it names nothing known.
 */
export function placeFromAddress(hash, markers) {
    const byTile = parseStart(hash);
    if (byTile) return byTile;
    const id = decodeURIComponent((hash || '').replace(/^#/, ''));
    if (!id) return null;
    const marker = markers.find((m) => m.id === id);
    if (!marker) return null;
    return { tileX: marker.tile[0], tileY: marker.tile[1], distance: viewDistance(marker), marker };
}
