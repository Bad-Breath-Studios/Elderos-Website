// World map page: loads the world, shows progress, starts the 3D view, or says plainly why it cannot.
import { dataBase, loadWorld } from './world-data.js';
import { canDraw3d, createScene, addFarPieces } from './scene.js';
import { createNear } from './near.js';
import { createMid } from './mid.js';
import { DETAIL } from './residency.js';
import { createSky, partName } from './sky.js';
import { createNames } from './names.js';
import { createHover } from './hover.js';
import { createLights } from './lights.js';
import { createLightMap } from './lightmap.js';
import { readDetail, startSettings } from './settings.js';
import { createMarkers } from './markers.js';
import { createUi } from './ui.js';
import { createTourPanel, stopView, tourAddress, tourStart } from './tour.js';
import { formatAddress, placeFromAddress, viewDistance } from './address.js';
import { startMusic } from './music.js';
import { startNotice } from './notice.js';
import { startOneAtATime } from './phone.js';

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

/** Marker icons, search, settings, the info box, and an address that follows the camera. */
function startAtlas(ctx) {
    let ui = null;
    const goTo = (marker) => {
        // a marker inside a building comes with the direction that faces its entrance
        ctx.glideTo(marker.tile[0], marker.tile[1], viewDistance(marker),
            marker.yaw == null ? null : { yaw: marker.yaw });
        ui.showInfo(marker);
    };
    const layer = createMarkers(ctx, document.getElementById('map-markers'), ctx.markers, goTo);
    ui = createUi(ctx.markers, layer, goTo);
    ctx.onFrame(() => layer.update());
    const names = createNames(ctx, document.getElementById('map-markers'), ctx.near);
    ctx.onFrame((nowMs) => names.update(nowMs));
    const hover = createHover(ctx, document.getElementById('map-markers'), ctx.near,
        (thing) => ui.showInfo({ name: thing.name, type: thing.npc ? 'NPC' : 'Object' }));
    ctx.onFrame((nowMs) => hover.update(nowMs));
    ctx.lights.setShown(DETAIL[readDetail()].live !== false);
    ctx.lightMap.setShown(DETAIL[readDetail()].live !== false);
    startSettings({
        detail(level) {
            ctx.near.setSettings(level);
            ctx.mid.setMaxHeld(level.midHeld);
            ctx.lights.setShown(level.live !== false);      // Low detail: no night lights
            ctx.lightMap.setShown(level.live !== false);
        },
        placeNames: (on) => layer.setNamesShown(on),
        markers: (on) => layer.setIconsShown(on),
        npcNames: (on) => names.setShown(on),
        dayNight: (on) => ctx.sky.setCycle(on),
    }, { get: ctx.sky.part, set: ctx.sky.setPart, name: partName }, ctx.heldTime ? { dayNight: false } : {});
    if (ctx.startMarker) ui.showInfo(ctx.startMarker);

    let tourStop = null;      // while the camera rests on a tour stop, the address names the stop
    ctx.controls.addEventListener('start', () => {      // the visitor took over
        tourStop = null;
        if (window.matchMedia('(pointer: coarse)').matches) hint.hidden = true;     // learned: give the room back
    });
    ctx.controls.addEventListener('end', () => {
        const target = ctx.controls.target;
        const address = formatAddress(target.x + ctx.world.originTile[0], ctx.world.originTile[1] - target.z,
            ctx.camera.position.distanceTo(target));
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${tourStop ?? address}`);
    });
    const tour = createTourPanel(ctx.tours, (tourShown, stop) => {
        tourStop = tourAddress(tourShown, stop);
        ui.hideInfo();
        const view = stopView(stop);
        ctx.glideTo(view.tileX, view.tileY, view.distance, { ...view, rest: stop.orbit ? 'orbit' : 'sway' });
        ctx.near.setUpperVisible(stop.roofs ? 'auto' : 'hide');
    }, () => {
        ctx.stopRest();
        ctx.near.setUpperVisible('auto');
        tourStop = null;
    });
    startOneAtATime();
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
        ctx.sky = createSky(ctx);
        ctx.onFrame((nowMs) => ctx.sky.update(nowMs));
        // ?time=0.4 opens the map at that part of the day and keeps it there (0 mid-morning, 0.385 sunset,
        // 0.635 midnight), so a link to a night view shows night
        const time = Number(new URLSearchParams(window.location.search).get('time'));
        ctx.heldTime = time > 0 && time < 1;
        if (ctx.heldTime) ctx.sky.setPart(time);
        // ?look=<yaw>,<pitch> turns the camera at the starting place (yaw 0 looks north, pitch 90 straight down)
        const look = (new URLSearchParams(window.location.search).get('look') || '').split(',').map(Number);
        if (start && look.length === 2 && look.every(Number.isFinite)) {
            ctx.glideTo(start.tileX, start.tileY, start.distance, { yaw: look[0], pitch: look[1] });
        }
        ctx.tours = await fetch(`${base}tour.json?v=${version}`)
            .then((response) => (response.ok ? response.json() : { tours: [] }))
            .then((file) => (Array.isArray(file.tours) ? file.tours : []))
            .catch(() => []);         // without it the map still shows, with no tours
        ctx.startTour = tourStart(window.location.hash, ctx.tours);
        ctx.startMarker = start?.marker ?? null;
        ctx.lightMap = createLightMap(ctx, base, version);
        ctx.onFrame((nowMs) => ctx.lightMap.update(nowMs));
        const result = await addFarPieces(ctx, base, (done, total) => {
            bar.style.width = `${Math.round((done / total) * 100)}%`;
        });
        if (result.loaded === 0) throw new Error('no map piece loaded');
        const textureInfo = await fetch(`${base}textures.json?v=${encodeURIComponent(world.version)}`)
            .then((response) => (response.ok ? response.json() : {}))
            .catch(() => ({}));       // without it the map still shows; animated textures stand still
        ctx.near = createNear(ctx, base, textureInfo, DETAIL[readDetail()]);
        ctx.onFrame((nowMs) => ctx.near.update(nowMs));
        const lightList = await fetch(`${base}lights.json?v=${version}`)
            .then((response) => (response.ok ? response.json() : {}))
            .catch(() => ({}));       // without it the nights are simply dark
        ctx.lights = createLights(ctx, lightList);
        ctx.onFrame((nowMs) => ctx.lights.update(nowMs));
        ctx.mid = createMid(ctx, base, DETAIL[readDetail()].midHeld);
        ctx.onFrame((nowMs) => ctx.mid.update(nowMs));
    } catch (error) {
        console.error('World map failed to load', error);
        return showFailure(LOAD_FAILED);
    }

    progress.hidden = true;
    hint.hidden = false;
    startAtlas(ctx);
    ctx.music = startMusic(document.getElementById('map-music'));
    window.addEventListener('resize', ctx.resize);
    ctx.start();
    window.elderosWorldMap = ctx;   // for tests and for looking around in the console
}

startNotice();
run();
