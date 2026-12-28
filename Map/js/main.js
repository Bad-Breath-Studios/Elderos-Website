// World map page: loads the world, shows progress, starts the 3D view, or says plainly why it cannot.
import { dataBase, loadWorld } from './world-data.js';
import { canDraw3d, createScene, addFarPieces } from './scene.js';
import { createNear } from './near.js';
import { createMid } from './mid.js';
import { DETAIL, pickDetail } from './residency.js';
import { createMarkers } from './markers.js';
import { createUi } from './ui.js';
import { createTourPanel, stopView, tourAddress, tourStart } from './tour.js';
import { formatAddress, placeFromAddress, viewDistance } from './address.js';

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

const DETAIL_KEY = 'elderos.map.detail';

function readDetail() {
    let stored = null;
    try {
        stored = localStorage.getItem(DETAIL_KEY);
    } catch {
        // storage is closed: use the default for this device
    }
    return pickDetail(stored, {
        touch: navigator.maxTouchPoints > 0,
        screenWidth: window.screen.width,
        screenHeight: window.screen.height,
    });
}

/** The detail choice in the filter list: changes what is held at once, and is remembered. */
function startDetailChoice(ctx) {
    const select = document.getElementById('map-detail');
    select.value = readDetail();
    select.addEventListener('change', () => {
        ctx.near.setSettings(DETAIL[select.value]);
        ctx.mid.setMaxHeld(DETAIL[select.value].midHeld);
        try {
            localStorage.setItem(DETAIL_KEY, select.value);
        } catch {
            // the choice still holds for this visit
        }
    });
}

/** Marker icons, search, filters, the info box, and an address that follows the camera. */
function startAtlas(ctx) {
    let ui = null;
    const goTo = (marker) => {
        ctx.glideTo(marker.tile[0], marker.tile[1], viewDistance(marker));
        ui.showInfo(marker);
    };
    const layer = createMarkers(ctx, document.getElementById('map-markers'), ctx.markers, goTo);
    ui = createUi(ctx.markers, layer, goTo);
    ctx.onFrame(() => layer.update());
    if (ctx.startMarker) ui.showInfo(ctx.startMarker);

    let orbitAfterGlide = false;
    let tourStop = null;      // while the camera rests on a tour stop, the address names the stop
    ctx.controls.addEventListener('start', () => {      // the visitor took over
        orbitAfterGlide = false;
        tourStop = null;
    });
    ctx.controls.addEventListener('end', () => {
        if (orbitAfterGlide) {          // a tour stop that turns: start once the camera has arrived
            orbitAfterGlide = false;
            ctx.setOrbit(true);
        }
        const target = ctx.controls.target;
        const address = formatAddress(target.x + ctx.world.originTile[0], ctx.world.originTile[1] - target.z,
            ctx.camera.position.distanceTo(target));
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${tourStop ?? address}`);
    });
    const tour = createTourPanel(ctx.tours, (tourShown, stop) => {
        tourStop = tourAddress(tourShown, stop);
        ui.hideInfo();
        const view = stopView(stop);
        ctx.setOrbit(false);
        ctx.glideTo(view.tileX, view.tileY, view.distance, view);
        ctx.near.setUpperVisible(stop.roofs ? 'auto' : 'hide');
        orbitAfterGlide = stop.orbit;
    }, () => {
        ctx.setOrbit(false);
        orbitAfterGlide = false;
        ctx.near.setUpperVisible('auto');
        tourStop = null;
    });
    if (ctx.startTour) tour.start(ctx.startTour.tour, ctx.startTour.stop);

    window.addEventListener('hashchange', () => {
        const at = tourStart(window.location.hash, ctx.tours);
        if (at) return tour.start(at.tour, at.stop);
        const place = placeFromAddress(window.location.hash, ctx.markers);
        if (!place) return;
        ctx.glideTo(place.tileX, place.tileY, place.distance);
        if (place.marker) ui.showInfo(place.marker);
    });
}

async function run() {
    const base = dataBase(window.location);
    if (!base) return showFailure(NOT_PUBLISHED);
    if (!canDraw3d()) return showFailure(NO_3D);

    let ctx;
    try {
        const { world, heights } = await loadWorld(base);
        const version = encodeURIComponent(world.version);
        const markers = await fetch(`${base}markers.json?v=${version}`)
            .then((response) => (response.ok ? response.json() : []))
            .catch(() => []);         // without them the map still shows, with no icons or search
        const start = placeFromAddress(window.location.hash, markers);
        ctx = createScene(canvas, world, heights, start);
        ctx.markers = markers;
        ctx.tours = await fetch(`${base}tour.json?v=${version}`)
            .then((response) => (response.ok ? response.json() : { tours: [] }))
            .then((file) => (Array.isArray(file.tours) ? file.tours : []))
            .catch(() => []);         // without it the map still shows, with no tours
        ctx.startTour = tourStart(window.location.hash, ctx.tours);
        ctx.startMarker = start?.marker ?? null;
        const result = await addFarPieces(ctx, base, (done, total) => {
            bar.style.width = `${Math.round((done / total) * 100)}%`;
        });
        if (result.loaded === 0) throw new Error('no map piece loaded');
        const textureInfo = await fetch(`${base}textures.json?v=${encodeURIComponent(world.version)}`)
            .then((response) => (response.ok ? response.json() : {}))
            .catch(() => ({}));       // without it the map still shows; animated textures stand still
        ctx.near = createNear(ctx, base, textureInfo, DETAIL[readDetail()]);
        ctx.onFrame((nowMs) => ctx.near.update(nowMs));
        ctx.mid = createMid(ctx, base, DETAIL[readDetail()].midHeld);
        ctx.onFrame((nowMs) => ctx.mid.update(nowMs));
    } catch (error) {
        console.error('World map failed to load', error);
        return showFailure(LOAD_FAILED);
    }

    progress.hidden = true;
    hint.hidden = false;
    startAtlas(ctx);
    startDetailChoice(ctx);
    window.addEventListener('resize', ctx.resize);
    ctx.start();
    window.elderosWorldMap = ctx;   // for tests and for looking around in the console
}

run();
