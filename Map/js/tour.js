// The guided tours: one per city, each a list of stops. The step logic is pure; the panel part draws the tour
// picker, the numbered stop list and the stop's text, and listens for clicks and keys.

/** Step logic over a list of stops: where we are and what the buttons do. No page, no drawing. */
export function createTourSteps(stops) {
    let index = -1;        // -1: the tour is not running
    const clamp = (i) => Math.max(0, Math.min(stops.length - 1, i));
    return {
        get running() { return index >= 0; },
        get index() { return index; },
        get count() { return stops.length; },
        get stop() { return index >= 0 ? stops[index] : null; },
        get isFirst() { return index === 0; },
        get isLast() { return index === stops.length - 1; },
        start(at = 0) { index = stops.length ? clamp(at) : -1; return this.stop; },
        next() { if (index >= 0) index = clamp(index + 1); return this.stop; },
        previous() { if (index >= 0) index = clamp(index - 1); return this.stop; },
        goTo(i) { if (stops.length) index = clamp(i); return this.stop; },
        leave() { index = -1; },
    };
}

/** Camera angles of a stop for the scene: yaw 0 looks north; pitch is degrees above the ground. */
export function stopView(stop) {
    return { tileX: stop.tile[0], tileY: stop.tile[1], distance: stop.distance, yaw: stop.yaw, pitch: stop.pitch };
}

/**
 * Which tour and stop an address starts at: "#tour" is the first tour, "#tour/<tour id>" that tour's first stop,
 * "#tour/<tour id>/<stop id>" that stop. Unknown ids fall back to the first. Null when the address does not ask
 * for a tour or there are none.
 */
export function tourStart(hash, tours) {
    const m = /^#tour(?:\/([^/]+))?(?:\/([^/]+))?$/.exec(hash || '');
    if (!m || tours.length === 0) return null;
    const tour = Math.max(0, m[1] ? tours.findIndex((t) => t.id === decodeURIComponent(m[1])) : 0);
    const stop = Math.max(0, m[2] ? tours[tour].stops.findIndex((s) => s.id === decodeURIComponent(m[2])) : 0);
    return { tour, stop };
}

/** The address of a stop, for sharing. */
export function tourAddress(tour, stop) {
    return `#tour/${encodeURIComponent(tour.id)}/${encodeURIComponent(stop.id)}`;
}

const PLAY_URL = 'https://play.elderos.io/';

/**
 * @param show called with (tour, stop) to move the camera and set roofs and turning
 * @param onLeave called when touring ends (camera stays where it is)
 * @returns {{ start(tourIndex?: number, stopIndex?: number): void, leave(): void, running(): boolean }}
 */
export function createTourPanel(tours, show, onLeave) {
    const panel = document.getElementById('map-tour');
    const count = document.getElementById('map-tour-count');
    const title = document.getElementById('map-tour-title');
    const text = document.getElementById('map-tour-text');
    const link = document.getElementById('map-tour-link');
    const previous = document.getElementById('map-tour-previous');
    const next = document.getElementById('map-tour-next');
    const play = document.getElementById('map-tour-play');
    const close = document.getElementById('map-tour-close');
    const listBox = document.getElementById('map-tour-list');
    const picker = document.getElementById('map-tour-pick');
    const list = document.getElementById('map-tour-stops');
    const startButton = document.getElementById('map-tour-start');

    let tour = null;
    let steps = createTourSteps([]);
    let rows = [];

    tours.forEach((t, i) => {
        const option = document.createElement('option');
        option.value = String(i);
        option.textContent = t.name;
        picker.append(option);
    });

    function open(tourIndex, stopIndex) {
        tour = tours[tourIndex];
        steps = createTourSteps(tour.stops);
        steps.start(stopIndex);
        picker.value = String(tourIndex);
        rows = tour.stops.map((stop, i) => {
            const item = document.createElement('li');
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'map-tour-row';
            const number = document.createElement('span');
            number.className = 'map-tour-number';
            number.textContent = String(i + 1);
            const name = document.createElement('span');
            name.className = 'map-tour-name';
            name.textContent = stop.short;
            row.append(number, name);
            row.addEventListener('click', () => { steps.goTo(i); draw(); });
            item.append(row);
            return item;
        });
        list.replaceChildren(...rows);
        draw();
    }

    function draw() {
        const stop = steps.stop;
        if (!stop) return;
        count.textContent = `${tour.name} \u00b7 Stop ${steps.index + 1} of ${steps.count}`;
        title.textContent = stop.title;
        text.replaceChildren(...stop.text.map((paragraph) => {
            const p = document.createElement('p');
            p.textContent = paragraph;
            return p;
        }));
        if (stop.link) {
            link.href = stop.link.href;
            link.textContent = stop.link.label;
        }
        link.hidden = !stop.link;
        previous.disabled = steps.isFirst;
        next.hidden = steps.isLast;
        play.hidden = !steps.isLast;
        rows.forEach((item, i) => {
            const current = i === steps.index;
            item.firstChild.classList.toggle('map-tour-row--current', current);
            if (current) item.scrollIntoView({ block: 'nearest' });
        });
        show(tour, stop);
    }

    function start(tourIndex = 0, stopIndex = 0) {
        if (tours.length === 0) return;
        panel.hidden = false;
        listBox.hidden = false;
        startButton.hidden = true;
        open(Math.max(0, Math.min(tours.length - 1, tourIndex)), stopIndex);
    }

    function leave() {
        if (!steps.running) return;
        steps.leave();
        panel.hidden = true;
        listBox.hidden = true;
        startButton.hidden = false;
        onLeave();
    }

    previous.addEventListener('click', () => { steps.previous(); draw(); });
    next.addEventListener('click', () => { steps.next(); draw(); });
    close.addEventListener('click', leave);
    startButton.addEventListener('click', () => start(0, 0));
    picker.addEventListener('change', () => open(Number(picker.value), 0));
    play.href = PLAY_URL;
    window.addEventListener('keydown', (event) => {
        const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement;
        if (!steps.running || typing) return;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') { steps.next(); draw(); event.preventDefault(); }
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') { steps.previous(); draw(); event.preventDefault(); }
        else if (event.key === 'Escape') leave();
    });

    startButton.hidden = tours.length === 0;
    return { start, leave, running: () => steps.running };
}
