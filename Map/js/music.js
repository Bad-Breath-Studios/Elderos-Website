// The world's theme, playing quietly under the map, with a button that turns it off and on.
// Browsers only let a page make sound after the visitor has clicked or pressed a key, so the song starts at
// the first click, key or touch. It is played through Web Audio (fetched and decoded by the page), not an
// <audio> element: the secret link's page policy allows the page to fetch its own files but not to embed media.
const KEY = 'elderos.map.music';
const FILE = 'assets/music/world-theme.mp3?v=1';
const VOLUME = 0.3;
const FADE_SECONDS = 2.5;

/** Whether the visitor turned the music off on an earlier visit. Anything but the stored "off" means on. */
export function readMuted(text) {
    return text === 'off';
}

/** The word the button says to a screen reader, and shows on hover. */
export function buttonLabel(muted) {
    return muted ? 'Turn the music on' : 'Turn the music off';
}

function stored() {
    try {
        return localStorage.getItem(KEY);
    } catch {
        return null;        // storage is closed: the music starts on
    }
}

function store(muted) {
    try {
        localStorage.setItem(KEY, muted ? 'off' : 'on');
    } catch {
        // the choice still holds for this visit
    }
}

/**
 * @param button the sound button; it is shown once the browser can play sound at all
 * @returns a function that reports the state, or undefined when this browser has no sound
 */
export function startMusic(button) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!button || !AudioContextClass) return;

    let muted = readMuted(stored());
    let audio = null;       // made at the first gesture
    let gain = null;
    let loading = false;
    let playing = false;

    function show() {
        button.setAttribute('aria-pressed', String(!muted));
        button.setAttribute('aria-label', buttonLabel(muted));
        button.title = buttonLabel(muted);
    }

    function fadeTo(level) {
        const now = audio.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(gain.gain.value, now);
        gain.gain.linearRampToValueAtTime(level, now + FADE_SECONDS);
    }

    async function load() {
        if (loading || playing) return;
        loading = true;
        try {
            const response = await fetch(FILE);
            if (!response.ok) throw new Error(`music: ${response.status}`);
            const buffer = await audio.decodeAudioData(await response.arrayBuffer());
            const source = audio.createBufferSource();
            source.buffer = buffer;
            source.loop = true;
            source.connect(gain);
            source.start();
            playing = true;
            if (!muted) fadeTo(VOLUME);
        } catch (error) {
            console.warn('The map music could not be played', error);
            button.hidden = true;       // a button that does nothing would only confuse
        } finally {
            loading = false;
        }
    }

    /** Runs inside a click, key press or touch: the only moment a browser lets sound start. */
    function wake() {
        if (muted) return;
        if (!audio) {
            audio = new AudioContextClass();
            gain = audio.createGain();
            gain.gain.value = 0;
            gain.connect(audio.destination);
        }
        if (audio.state === 'suspended') audio.resume().catch(() => {});
        load();
    }

    function firstGesture(event) {
        if (event.target instanceof Node && button.contains(event.target)) return;     // the button decides for itself
        wake();
        if (audio) stopListening();
    }
    function stopListening() {
        for (const type of ['pointerdown', 'keydown', 'touchend']) window.removeEventListener(type, firstGesture, true);
    }
    for (const type of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(type, firstGesture, true);

    button.addEventListener('click', () => {
        muted = !muted;
        store(muted);
        show();
        if (muted) {
            if (playing) fadeTo(0);
            return;
        }
        wake();
        stopListening();
        if (playing) fadeTo(VOLUME);
    });

    // a tab in the background goes quiet, and picks the song up where it left off
    document.addEventListener('visibilitychange', () => {
        if (!audio) return;
        if (document.hidden) audio.suspend().catch(() => {});
        else if (!muted) audio.resume().catch(() => {});
    });

    show();
    button.hidden = false;
    /** For tests: what the music is doing right now. */
    return () => ({ muted, playing, context: audio ? audio.state : 'none', level: gain ? gain.gain.value : 0 });
}
