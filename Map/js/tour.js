// The guided tour. The step logic is pure; the panel part draws it and listens for clicks and keys.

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
 * Which stop an address starts the tour at: "#tour" is the first, "#tour/<stop id>" that stop (the first when
 * the id is unknown). -1 when the address does not ask for the tour or there are no stops.
 */
export function tourStart(hash, stops) {
    const m = /^#tour(?:\/(.+))?$/.exec(hash || '');
    if (!m || stops.length === 0) return -1;
    const at = m[1] ? stops.findIndex((stop) => stop.id === decodeURIComponent(m[1])) : 0;
    return Math.max(0, at);
}

const PLAY_URL = 'https://play.elderos.io/';

/**
 * @param show called with a stop to move the camera and set roofs and turning
 * @param onLeave called when the tour ends (camera stays where it is)
 * @returns {{ start(at?: number): void, leave(): void, running(): boolean }}
 */
export function createTourPanel(stops, show, onLeave) {
    const steps = createTourSteps(stops);
    const panel = document.getElementById('map-tour');
    const count = document.getElementById('map-tour-count');
    const title = document.getElementById('map-tour-title');
    const text = document.getElementById('map-tour-text');
    const link = document.getElementById('map-tour-link');
    const previous = document.getElementById('map-tour-previous');
    const next = document.getElementById('map-tour-next');
    const play = document.getElementById('map-tour-play');
    const close = document.getElementById('map-tour-close');
    const list = document.getElementById('map-tour-stops');
    const startButton = document.getElementById('map-tour-start');

    const chips = stops.map((stop, i) => {
        const item = document.createElement('li');
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'map-tour-chip';
        chip.title = stop.short;
        chip.textContent = String(i + 1);
        chip.setAttribute('aria-label', `Stop ${i + 1}: ${stop.short}`);
        chip.addEventListener('click', () => { steps.goTo(i); draw(); });
        item.append(chip);
        list.append(item);
        return chip;
    });

    function draw() {
        const stop = steps.stop;
        if (!stop) return;
        count.textContent = `Stop ${steps.index + 1} of ${steps.count}`;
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
        chips.forEach((chip, i) => chip.classList.toggle('map-tour-chip--current', i === steps.index));
        show(stop);
    }

    function start(at = 0) {
        if (!steps.start(at)) return;
        panel.hidden = false;
        startButton.hidden = true;
        draw();
    }

    function leave() {
        if (!steps.running) return;
        steps.leave();
        panel.hidden = true;
        startButton.hidden = false;
        onLeave();
    }

    previous.addEventListener('click', () => { steps.previous(); draw(); });
    next.addEventListener('click', () => { steps.next(); draw(); });
    close.addEventListener('click', leave);
    startButton.addEventListener('click', () => start(0));
    play.href = PLAY_URL;
    window.addEventListener('keydown', (event) => {
        if (!steps.running || event.target instanceof HTMLInputElement) return;
        if (event.key === 'ArrowRight') { steps.next(); draw(); }
        else if (event.key === 'ArrowLeft') { steps.previous(); draw(); }
        else if (event.key === 'Escape') leave();
    });

    startButton.hidden = stops.length === 0;
    return { start, leave, running: () => steps.running };
}
