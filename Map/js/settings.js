// The Settings box: how much detail to draw and a few switches. Every choice is remembered on this device.
import { DETAIL, pickDetail } from './residency.js';

const DETAIL_KEY = 'elderos.map.detail';
const SWITCH_KEY = 'elderos.map.settings';
export const SWITCH_DEFAULTS = { placeNames: true, markers: true, npcNames: false, dayNight: true };

function stored(key) {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;        // storage is closed: defaults apply
    }
}

function store(key, value) {
    try {
        localStorage.setItem(key, value);
    } catch {
        // the choice still holds for this visit
    }
}

/** The detail level to start with: the remembered one, else by device. */
export function readDetail() {
    return pickDetail(stored(DETAIL_KEY), {
        touch: navigator.maxTouchPoints > 0,
        screenWidth: window.screen.width,
        screenHeight: window.screen.height,
    });
}

/** The remembered switches over the defaults; anything that is not true or false is ignored. */
export function readSwitches(text) {
    const out = { ...SWITCH_DEFAULTS };
    try {
        const saved = JSON.parse(text || '{}');
        for (const key of Object.keys(out)) if (typeof saved?.[key] === 'boolean') out[key] = saved[key];
    } catch {
        // not ours or damaged: defaults
    }
    return out;
}

/**
 * @param apply { detail(level settings), placeNames(on), markers(on), npcNames(on), dayNight(on) }: each is called once at the
 *              start with the remembered choice and again whenever the visitor changes it
 * @param forNow switches to start this visit with instead of the remembered ones (not stored)
 * @param time { get(): part of the day 0 to 1, set(part), name(part): word for it }: the time-of-day slider
 */
export function startSettings(apply, time, forNow = {}) {
    const box = document.getElementById('map-settings');
    const toggle = document.getElementById('map-settings-toggle');
    toggle.addEventListener('click', () => {
        const open = box.hidden;
        box.hidden = !open;
        toggle.setAttribute('aria-expanded', String(open));
    });

    const levels = [...document.querySelectorAll('#map-detail [data-value]')];
    function showDetail(value) {
        for (const button of levels) button.setAttribute('aria-checked', String(button.dataset.value === value));
    }
    showDetail(readDetail());
    for (const button of levels) {
        button.addEventListener('click', () => {
            showDetail(button.dataset.value);
            store(DETAIL_KEY, button.dataset.value);
            apply.detail(DETAIL[button.dataset.value]);
        });
    }

    // time of day: dragging sets it; while time passes the slider follows along
    const slider = document.getElementById('map-time');
    const timeName = document.getElementById('map-time-name');
    let dragging = false;
    function showTime(part) {
        slider.style.setProperty('--at', `${part * 100}%`);
        timeName.textContent = time.name(part);
    }
    slider.addEventListener('input', () => {
        const part = Number(slider.value) / 1000;
        time.set(part);
        showTime(part);
    });
    slider.addEventListener('pointerdown', () => { dragging = true; });
    window.addEventListener('pointerup', () => { dragging = false; });
    setInterval(() => {
        if (dragging || box.hidden) return;
        slider.value = String(Math.round(time.get() * 1000));
        showTime(time.get());
    }, 500);
    showTime(time.get());

    const switches = { ...readSwitches(stored(SWITCH_KEY)), ...forNow };
    for (const button of document.querySelectorAll('#map-settings [data-setting]')) {
        const key = button.dataset.setting;
        button.setAttribute('aria-checked', String(switches[key]));
        apply[key](switches[key]);
        button.addEventListener('click', () => {
            switches[key] = !switches[key];
            button.setAttribute('aria-checked', String(switches[key]));
            store(SWITCH_KEY, JSON.stringify(switches));
            apply[key](switches[key]);
        });
    }
}
