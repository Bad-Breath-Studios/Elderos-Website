// The map's panel: search box with results, the filter switches, and the info box for a picked place.
import { search } from './search.js';
import { KINDS, kindLabels } from './markers.js';

const FILTER_KEY = 'elderos.map.hiddenKinds';

function readHidden() {
    try {
        const stored = JSON.parse(localStorage.getItem(FILTER_KEY) || '[]');
        return new Set(Array.isArray(stored) ? stored.filter((kind) => typeof kind === 'string') : []);
    } catch {
        return new Set();
    }
}

function writeHidden(hidden) {
    try {
        localStorage.setItem(FILTER_KEY, JSON.stringify([...hidden]));
    } catch {
        // private mode or storage full: the switches still work for this visit
    }
}

/**
 * @param markerLayer from createMarkers
 * @param goTo called with a marker to move the camera to it
 * @returns {{ showInfo(marker): void, hideInfo(): void }}
 */
export function createUi(markers, markerLayer, goTo) {
    const panel = document.getElementById('map-panel');
    const input = document.getElementById('map-search');
    const results = document.getElementById('map-results');
    const filters = document.getElementById('map-filters');
    const filterToggle = document.getElementById('map-filter-toggle');
    const info = document.getElementById('map-info');
    const infoName = document.getElementById('map-info-name');
    const infoKind = document.getElementById('map-info-kind');
    const infoClose = document.getElementById('map-info-close');
    const labels = kindLabels();

    function showInfo(marker) {
        infoName.textContent = marker.name;
        const kind = labels[marker.type] || marker.type;
        const sameAsName = kind.toLowerCase() === marker.name.toLowerCase();
        infoKind.textContent = [sameAsName ? null : kind, marker.region].filter(Boolean).join(' \u00b7 ');
        info.hidden = false;
    }
    function hideInfo() { info.hidden = true; }
    infoClose.addEventListener('click', hideInfo);

    // search
    function pick(marker) {
        results.replaceChildren();
        results.hidden = true;
        input.value = marker.name;
        input.blur();
        goTo(marker);
    }
    function refresh() {
        const found = search(markers, input.value, labels);
        results.replaceChildren(...found.map((marker) => {
            const row = document.createElement('li');
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'map-result';
            const name = document.createElement('span');
            name.className = 'map-result-name';
            name.textContent = marker.name;
            const kind = document.createElement('span');
            kind.className = 'map-result-kind';
            kind.textContent = [labels[marker.type], marker.region].filter(Boolean).join(' \u00b7 ');
            button.append(name, kind);
            button.addEventListener('click', () => pick(marker));
            row.append(button);
            return row;
        }));
        results.hidden = found.length === 0;
    }
    input.addEventListener('input', refresh);
    input.addEventListener('focus', refresh);
    input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            const first = search(markers, input.value, labels, 1)[0];
            if (first) pick(first);
        } else if (event.key === 'Escape') {
            results.hidden = true;
            input.blur();
        }
    });

    // filter switches
    const hidden = readHidden();
    for (const kind of markerLayer.kindsPresent()) {
        const row = document.createElement('label');
        row.className = 'map-filter';
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = !hidden.has(kind);
        const dot = document.createElement('span');
        dot.className = `map-filter-dot map-marker--${kind}`;
        const text = document.createElement('span');
        text.textContent = KINDS[kind].label;
        row.append(box, dot, text);
        box.addEventListener('change', () => {
            if (box.checked) hidden.delete(kind);
            else hidden.add(kind);
            markerLayer.setKindShown(kind, box.checked);
            writeHidden(hidden);
        });
        markerLayer.setKindShown(kind, box.checked);
        filters.append(row);
    }
    filterToggle.addEventListener('click', () => {
        const open = filters.hidden;
        filters.hidden = !open;
        filterToggle.setAttribute('aria-expanded', String(open));
    });

    panel.hidden = false;
    return { showInfo, hideInfo };
}
