// Small screens: which screens count as a phone, and the one-list-at-a-time rule for them.

/** Phones, upright or on their side. Keep in step with the phone part of css/map.css. */
export const PHONE = '(max-width: 640px), (max-height: 500px)';

export function isPhone() {
    return window.matchMedia(PHONE).matches;
}

/** On a phone, opening Tours or Settings, or searching, closes the others: there is room for one. */
export function startOneAtATime() {
    const tours = document.getElementById('map-tours-toggle');
    const settings = document.getElementById('map-settings-toggle');
    const input = document.getElementById('map-search');
    const results = document.getElementById('map-results');
    const close = (toggle) => {
        if (toggle.getAttribute('aria-expanded') === 'true') toggle.click();
    };
    settings.addEventListener('click', () => {
        if (!isPhone() || settings.getAttribute('aria-expanded') !== 'true') return;
        results.hidden = true;
        close(tours);
    });
    input.addEventListener('focus', () => {
        if (!isPhone()) return;
        close(settings);
        close(tours);
    });
    // a touch on the map itself puts the lists away
    document.getElementById('map-canvas').addEventListener('pointerdown', () => {
        if (!isPhone()) return;
        results.hidden = true;
        input.blur();
        close(settings);
        close(tours);
    });
}
