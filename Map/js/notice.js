// The "still in development" notice: a screen to click through before the map, once per device, and a button in
// the panel that opens it again. The map loads behind it. Raise VERSION to show a changed text to everyone again.
const KEY = 'elderos.map.notice';
export const VERSION = '1';

/** Whether this device still has to see the notice. */
export function mustShow(seen) {
    return seen !== VERSION;
}

function stored() {
    try {
        return localStorage.getItem(KEY);
    } catch {
        return null;        // storage is closed: shown on every visit
    }
}

export function startNotice() {
    const notice = document.getElementById('map-notice');
    document.getElementById('map-notice-open').addEventListener('click', () => notice.showModal());
    document.getElementById('map-notice-ok').addEventListener('click', () => {
        notice.close();
        try {
            localStorage.setItem(KEY, VERSION);
        } catch {
            // it holds for this visit
        }
    });
    // The button is the way in, not Escape (which would also close the tour behind the notice).
    window.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || !notice.open) return;
        event.preventDefault();
        event.stopImmediatePropagation();
    }, true);
    if (mustShow(stored())) notice.showModal();
}
