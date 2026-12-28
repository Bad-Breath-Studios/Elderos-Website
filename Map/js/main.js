// World map page: loads the world, shows progress, starts the 3D view, or says plainly why it cannot.
import { dataBase, loadWorld, parseStart } from './world-data.js';
import { canDraw3d, createScene, addFarPieces } from './scene.js';
import { createNear } from './near.js';

const NOT_PUBLISHED = 'The world map is not open yet. Check back soon.';
const NO_3D = 'Your browser cannot show 3D graphics, so the map cannot be drawn here. Try another browser or device.';
const LOAD_FAILED = 'The world map could not be loaded. Please try again in a moment.';

const canvas = document.getElementById('map-canvas');
const progress = document.getElementById('map-progress');
const bar = document.getElementById('map-progress-bar');
const fail = document.getElementById('map-fail');
const failText = document.getElementById('map-fail-text');
const hint = document.getElementById('map-hint');

function showFailure(message) {
    progress.hidden = true;
    failText.textContent = message;
    fail.hidden = false;
}

async function run() {
    const base = dataBase(window.location);
    if (!base) return showFailure(NOT_PUBLISHED);
    if (!canDraw3d()) return showFailure(NO_3D);

    let ctx;
    try {
        const { world, heights } = await loadWorld(base);
        ctx = createScene(canvas, world, heights, parseStart(window.location.hash));
        const result = await addFarPieces(ctx, base, (done, total) => {
            bar.style.width = `${Math.round((done / total) * 100)}%`;
        });
        if (result.loaded === 0) throw new Error('no map piece loaded');
        const textureInfo = await fetch(`${base}textures.json?v=${encodeURIComponent(world.version)}`)
            .then((response) => (response.ok ? response.json() : {}))
            .catch(() => ({}));       // without it the map still shows; animated textures stand still
        ctx.near = createNear(ctx, base, textureInfo);
        ctx.onFrame((nowMs) => ctx.near.update(nowMs));
    } catch (error) {
        console.error('World map failed to load', error);
        return showFailure(LOAD_FAILED);
    }

    progress.hidden = true;
    hint.hidden = false;
    window.addEventListener('resize', ctx.resize);
    ctx.start();
    window.elderosWorldMap = ctx;   // for tests and for looking around in the console
}

run();
