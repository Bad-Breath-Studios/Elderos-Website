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
const TOURS_OPEN_KEY = 'elderos.map.toursOpen';

/**
 * The tours as an accordion in the left column: one heading per tour, and under the open one its numbered stops.
 * Opening a heading starts that tour; the stop's text and Previous / Next sit in the story box at the bottom.
 *
 * @param show called with (tour, stop) to move the camera and set roofs and turning
 * @param onLeave called when touring ends (camera stays where it is)
 * @returns {{ start(tourIndex?: number, stopIndex?: number): void, leave(): void, running(): boolean }}
 */
export function createTourPanel(tours, show, onLeave) {
    const story = document.getElementById('map-tour');
    const count = document.getElementById('map-tour-count');
    const title = document.getElementById('map-tour-title');
    const text = document.getElementById('map-tour-text');
    const link = document.getElementById('map-tour-link');
    const previous = document.getElementById('map-tour-previous');
    const next = document.getElementById('map-tour-next');
    const play = document.getElementById('map-tour-play');
    const close = document.getElementById('map-tour-close');
    const box = document.getElementById('map-tours');
    const toggle = document.getElementById('map-tours-toggle');
    const body = document.getElementById('map-tours-body');

    let tour = null;
    let steps = createTourSteps([]);

    const sections = tours.map((t, tourIndex) => {
        const section = document.createElement('section');
        section.className = 'map-tours-city';
        const head = document.createElement('button');
        head.type = 'button';
        head.className = 'map-tours-head';
        head.setAttribute('aria-expanded', 'false');
        const name = document.createElement('span');
        name.className = 'map-tours-name';
        name.textContent = t.name;
        const size = document.createElement('span');
        size.className = 'map-tours-size';
        size.textContent = String(t.stops.length);
        head.append(name, size);
        const list = document.createElement('ol');
        list.className = 'map-tour-stops';
        list.hidden = true;
        const rows = t.stops.map((stop, i) => {
            const item = document.createElement('li');
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'map-tour-row';
            const number = document.createElement('span');
            number.className = 'map-tour-number';
            number.textContent = String(i + 1);
            const label = document.createElement('span');
            label.textContent = stop.short;
            row.append(number, label);
            row.addEventListener('click', () => { steps.goTo(i); draw(); });
            item.append(row);
            list.append(item);
            return row;
        });
        head.addEventListener('click', () => {
            if (tour === t && steps.running) leave();       // a second click on the open tour closes it
            else start(tourIndex, 0);
        });
        section.append(head, list);
        body.append(section);
        return { tour: t, section, head, list, rows };
    });

    function markOpen() {
        for (const s of sections) {
            const open = steps.running && s.tour === tour;
            s.section.classList.toggle('map-tours-city--open', open);
            s.head.setAttribute('aria-expanded', String(open));
            s.list.hidden = !open;
        }
    }

    function draw() {
        const stop = steps.stop;
        if (!stop) return;
        count.textContent = `${tour.name} \u00b7 ${steps.index + 1} of ${steps.count}`;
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
        const section = sections.find((s) => s.tour === tour);
        section.rows.forEach((row, i) => row.classList.toggle('map-tour-row--current', i === steps.index));
        section.rows[steps.index].scrollIntoView({ block: 'nearest' });
        show(tour, stop);
    }

    function setListOpen(open) {
        body.hidden = !open;
        toggle.setAttribute('aria-expanded', String(open));
    }

    function start(tourIndex = 0, stopIndex = 0) {
        if (tours.length === 0) return;
        tour = tours[Math.max(0, Math.min(tours.length - 1, tourIndex))];
        steps = createTourSteps(tour.stops);
        steps.start(stopIndex);
        story.hidden = false;
        setListOpen(true);
        markOpen();
        draw();
    }

    function leave() {
        if (!steps.running) return;
        steps.leave();
        story.hidden = true;
        markOpen();
        onLeave();
    }

    previous.addEventListener('click', () => { steps.previous(); draw(); });
    next.addEventListener('click', () => { steps.next(); draw(); });
    close.addEventListener('click', leave);
    toggle.addEventListener('click', () => {
        const open = body.hidden;
        setListOpen(open);
        try {
            localStorage.setItem(TOURS_OPEN_KEY, open ? '1' : '0');
        } catch {
            // the choice still holds for this visit
        }
    });
    play.href = PLAY_URL;
    window.addEventListener('keydown', (event) => {
        if (!steps.running || event.target instanceof HTMLInputElement) return;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') { steps.next(); draw(); event.preventDefault(); }
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') { steps.previous(); draw(); event.preventDefault(); }
        else if (event.key === 'Escape') leave();
    });

    let stored = null;
    try {
        stored = localStorage.getItem(TOURS_OPEN_KEY);
    } catch {
        // storage is closed: use the default
    }
    setListOpen(stored === null ? window.innerWidth >= 900 : stored === '1');   // closed at first on small screens
    box.hidden = tours.length === 0;
    return { start, leave, running: () => steps.running };
}
