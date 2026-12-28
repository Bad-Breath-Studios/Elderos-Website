// Which map squares to hold in full detail. Pure: no drawing, no loading.
// A target is in viewer space ({ x, z }); squares are [squareX, squareY]; keys are "x_y".

const SQUARE_TILES = 64;

/** Distances in tiles. */
export const DEFAULT_SETTINGS = {
    nearDistance: 320,   // full detail only when the camera is this close to what it looks at
    loadRadius: 100,     // squares whose nearest point is within this of the target are loaded
    keepRadius: 170,     // a held square further than this is dropped
    maxHeld: 16,
    leaveFactor: 1.25,   // full detail is dropped only past nearDistance * this, so it does not flicker at the edge
};

export function squareKey(square) {
    return `${square[0]}_${square[1]}`;
}

/** Distance in tiles from the target to the nearest point of a square (0 inside it). */
export function distanceToSquare(world, target, square) {
    const tileX = target.x + world.originTile[0];
    const tileY = world.originTile[1] - target.z;
    const minX = square[0] * SQUARE_TILES;
    const minY = square[1] * SQUARE_TILES;
    const dx = Math.max(minX - tileX, 0, tileX - (minX + SQUARE_TILES));
    const dy = Math.max(minY - tileY, 0, tileY - (minY + SQUARE_TILES));
    return Math.hypot(dx, dy);
}

/** Squares that should be held in full detail now, nearest first. Empty when the camera is far away. */
export function wanted(world, target, distance, settings = DEFAULT_SETTINGS) {
    if (distance > settings.nearDistance) return [];
    return world.squares
        .map((square) => ({ square, d: distanceToSquare(world, target, square) }))
        .filter((entry) => entry.d <= settings.loadRadius)
        .sort((a, b) => a.d - b.d)
        .slice(0, settings.maxHeld)
        .map((entry) => entry.square);
}

/** Keys of held squares to let go of: all of them once the camera is far, else those out of range or over the cap. */
export function toDrop(world, target, distance, held, settings = DEFAULT_SETTINGS) {
    if (distance > settings.nearDistance * settings.leaveFactor) return held.map(squareKey);
    const ranked = held
        .map((square) => ({ key: squareKey(square), d: distanceToSquare(world, target, square) }))
        .sort((a, b) => a.d - b.d);
    return ranked
        .filter((entry, index) => entry.d > settings.keepRadius || index >= settings.maxHeld)
        .map((entry) => entry.key);
}

/** Detail levels a visitor can pick. `live`: whether animated objects and NPCs are shown;
 * `midHeld`: how many squares show their simplified buildings and trees from afar. */
export const DETAIL = {
    low: { ...DEFAULT_SETTINGS, nearDistance: 200, loadRadius: 40, keepRadius: 110, maxHeld: 6, live: false, midHeld: 12 },
    medium: { ...DEFAULT_SETTINGS, maxHeld: 12, live: true, midHeld: 40 },
    high: { ...DEFAULT_SETTINGS, nearDistance: 420, loadRadius: 140, keepRadius: 220, maxHeld: 24, live: true, midHeld: 90 },
};

/** The stored choice when it is a known level, else low on phones and small screens, medium elsewhere. */
export function pickDetail(stored, device) {
    if (Object.hasOwn(DETAIL, stored)) return stored;
    const small = Math.min(device.screenWidth, device.screenHeight) < 700;
    return device.touch && small ? 'low' : 'medium';
}
