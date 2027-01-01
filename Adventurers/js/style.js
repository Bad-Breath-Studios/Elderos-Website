/* Adventurers: puts a player's chosen presets on the page (the looks are in css/presets.css). */
const ProfileStyleView = (() => {
    'use strict';

    // Together at most 24 moving elements
    const PAGE_PARTICLES = 16;
    const HEADER_PARTICLES = 8;

    /**
     * Shows `style` (the `style` object of a profile) and takes off whatever was shown before.
     * Anything the catalogue does not know is skipped; without a catalogue the page keeps its default look.
     */
    function apply(style, catalogue) {
        const root = document.getElementById('profile-root');
        if (!root) return;

        const classes = ProfileModel.styleClasses(style, catalogue);
        [...root.classList].filter(c => c.startsWith('ps-') && !classes.includes(c)).forEach(c => root.classList.remove(c));
        root.classList.add(...classes);

        const header = root.querySelector('.profile-header');
        const banner = ProfileModel.chosenPreset(style, 'banner', catalogue);
        root.classList.toggle('ps-has-banner', !!banner);
        if (header) {
            if (banner) header.style.setProperty('--ps-banner', `url("${ProfileModel.bannerUrl(banner.image)}")`);
            else header.style.removeProperty('--ps-banner');
        }

        const effect = !!ProfileModel.chosenPreset(style, 'effect', catalogue);
        layer(root, 'ps-backdrop', classes.length > 0, el => { el.innerHTML = '<div class="ps-pattern"></div>'; });
        layer(root, 'ps-particles', effect, el => fill(el, PAGE_PARTICLES));
        if (header) layer(header, 'ps-header-particles', effect, el => fill(el, HEADER_PARTICLES));
    }

    // Adds or removes one decoration layer; it is always the first child, so the content is drawn over it
    function layer(parent, name, wanted, build) {
        const old = parent.querySelector(`:scope > .${name}`);
        if (!wanted) {
            if (old) old.remove();
        } else if (!old) {
            const el = document.createElement('div');
            el.className = name;
            el.setAttribute('aria-hidden', 'true');
            build(el);
            parent.prepend(el);
        }
    }

    // Spreads the particles evenly but not in step; most of them to the sides, where the page is empty
    function fill(box, count) {
        for (let i = 0; i < count; i++) {
            const spread = (i * 0.618034) % 1;
            const side = i % 5; // two left, two right, one anywhere
            const x = side === 4 ? spread * 100 : (side % 2 ? 84 + spread * 15 : 1 + spread * 15);
            const el = document.createElement('i');
            el.style.setProperty('--x', `${(count === HEADER_PARTICLES ? ((i + spread) / count) * 100 : x).toFixed(1)}%`);
            el.style.setProperty('--y', `${((i * 0.37 + 0.12) % 1 * 100).toFixed(1)}%`);
            el.style.setProperty('--at', ((i * 0.755) % 1).toFixed(3));
            el.style.setProperty('--size', (0.6 + ((i * 0.43) % 1) * 0.8).toFixed(2));
            box.appendChild(el);
        }
    }

    // A theme whose colour moves (Prismatic and the ps-hue-* ones) runs on several elements, and one that was hidden starts over when its tab opens: keep them all in step
    document.addEventListener('animationstart', (e) => {
        if (!e.animationName.startsWith('ps-hue')) return;
        e.target.getAnimations().filter(a => a.animationName === e.animationName).forEach(a => { a.startTime = 0; });
    });

    return { apply, fill, HEADER_PARTICLES };
})();
