/* Adventurers: the Customise editor. A player picks presets and showcase stats for their own profile, sees them on the
   page at once, and saves them to the Hub. profile.js calls init() when the preset catalogue has arrived. */
const ProfileEditor = (() => {
    'use strict';

    const { escapeHtml, showToast, SKILLS } = Profile;

    const STORE_URL = 'https://store.elderos.io';
    const ACCOUNT_URL = 'https://account.elderos.io';
    const SAVE_TIMEOUT = 15000;

    // In the order they are shown; a kind the catalogue has no presets for gets no group
    const GROUPS = [
        { kind: 'banner', title: 'Banner' },
        { kind: 'theme', title: 'Theme' },
        { kind: 'frame', title: 'Frame' },
        { kind: 'nameStyle', title: 'Name' },
        { kind: 'pattern', title: 'Pattern' },
        { kind: 'effect', title: 'Effect', note: 'Shows on larger screens, not on phones.' },
    ];

    let data = null;
    let catalogue = null;

    // While the editor is open: { root, panel, draft, savedStyle, showcaseShown, opener, saving, watcher }
    let open = null;

    // === Start ===
    function init(profile, presets) {
        if (!Profile.isOwner(profile)) return;
        data = profile;
        catalogue = presets;
        Profile.canCustomise = !Profile.styleUnavailable && ProfileModel.canCustomise(presets);
        Profile.openEditor = openEditor;
        if (!Profile.canCustomise) return;

        const button = document.createElement('button');
        button.type = 'button';
        button.id = 'customise-btn';
        button.className = 'ed-open-btn';
        button.textContent = 'Customise';
        button.addEventListener('click', openEditor);
        const social = document.querySelector('#profile-root .profile-social');
        social.classList.add('ed-has-btn');
        social.append(button);
        Profile.refresh('overview'); // its "Pin your best stats" box has a button too

        const kept = readKept();
        if (kept) {
            button.focus(); // where the focus goes back to
            openWith(ProfileModel.resumeDraft(kept, data, catalogue));
            open.showcaseShown = true;
            showDraft();
        }
    }

    function openEditor() {
        if (open) return;
        if (!Profile.canCustomise) {
            // An empty style or catalogue arrived, and saving replaces the whole style: the player's real one would be lost
            showToast("Your profile style can't be loaded right now. Try again in a minute.", 'error');
            return;
        }

        openWith(ProfileModel.editorDraft(data, catalogue));
    }

    function openWith(draft) {
        const root = document.createElement('div');
        root.className = 'ed';
        root.innerHTML = view(draft);
        document.body.append(root);
        document.body.classList.add('ed-is-open');
        open = {
            root, draft, panel: root.querySelector('.ed-panel'), savedStyle: data.style,
            showcaseShown: false, opener: document.activeElement, saving: false, watcher: null,
        };

        root.querySelectorAll('.ps-particles').forEach(box => ProfileStyleView.fill(box, ProfileStyleView.HEADER_PARTICLES));
        dressSamples();
        lockTakenStats();
        stopUnseenMotion();
        fadeJump();

        root.querySelector('.ed-jump').addEventListener('scroll', fadeJump);
        window.addEventListener('resize', fadeJump);
        root.addEventListener('click', onClick);
        root.addEventListener('change', onChange);
        document.addEventListener('keydown', onKey, true); // before the navbar's: its Escape closes the login window
        open.panel.focus();
    }

    // Takes the editor away; what the page shows is the caller's business
    function close() {
        const { root, opener, watcher } = open;
        open = null;
        forgetKept();
        watcher.disconnect();
        window.removeEventListener('resize', fadeJump);
        document.removeEventListener('keydown', onKey, true);
        document.body.classList.remove('ed-is-open');
        root.remove();
        // The Overview button is a new element after a redraw
        const target = opener && opener.isConnected && opener !== document.body ? opener : document.getElementById('customise-btn');
        if (target) target.focus();
    }

    function cancel() {
        if (open.saving) return;
        showStyle(open.savedStyle, open.showcaseShown);
        close();
    }

    function showStyle(style, redrawShowcase) {
        data.style = style;
        ProfileStyleView.apply(style, catalogue);
        if (redrawShowcase) Profile.refresh('overview');
    }

    // === Choices kept over a new login, which reloads the page ===
    const keptKey = () => `elderos_profile_draft:${data.username.toLowerCase()}`;

    // sessionStorage can be switched off; then the choices are simply not kept
    function readKept() {
        try { return ProfileModel.unpackDraft(sessionStorage.getItem(keptKey()), data.username, Date.now()); } catch { return null; }
    }

    function keep() {
        try { sessionStorage.setItem(keptKey(), ProfileModel.packDraft(data.username, open.draft.changes, Date.now())); } catch { /* not kept */ }
    }

    function forgetKept() {
        try { sessionStorage.removeItem(keptKey()); } catch { /* nothing was kept */ }
    }

    // === Building the panel ===
    const COME_BACK = {
        all: ". They come back if your rank does, as long as you don't save.",
        some: ". Some come back if your rank does, as long as you don't save.",
        none: '',
    };

    function view(draft) {
        const groups = GROUPS
            .map(group => ({ ...group, presets: catalogue.presets.filter(p => ProfileModel.usable(p) && p.kind === group.kind) }))
            .filter(group => group.presets.length);
        const sections = groups.map(group => ({ id: group.kind, title: group.title, html: presetGroup(group, draft) }));
        const showcase = { id: 'showcase', title: 'Showcase', html: showcaseGroup(draft) };
        // For a player who has nothing unlocked the showcase is what they came for
        if (groups.some(group => group.presets.some(isUnlocked))) sections.push(showcase);
        else sections.unshift(showcase);

        return `
            <div class="ed-backdrop"></div>
            <section class="ed-panel" role="dialog" aria-modal="true" aria-labelledby="ed-title" ${draft.removed.length ? 'aria-describedby="ed-removed"' : ''} tabindex="-1">
                <div class="ed-head">
                    <h2 id="ed-title">Customise</h2>
                    <button type="button" class="ed-close" data-do="cancel" aria-label="Close without saving">&times;</button>
                </div>
                <nav class="ed-jump" aria-label="Customise sections">
                    ${sections.map(s => `<button type="button" data-jump="${s.id}">${s.title}</button>`).join('')}
                </nav>
                <div class="ed-body">
                    ${draft.removed.length ? `<p class="ed-removed" id="ed-removed">Some of your saved choices are no longer available and will be removed when you save: <strong>${escapeHtml(draft.removed.join(', '))}</strong>${COME_BACK[draft.returns]}</p>` : ''}
                    ${sections.map(s => `
                    <div class="ed-group" role="group" aria-labelledby="ed-h-${s.id}" data-group="${s.id}">
                        <h3 id="ed-h-${s.id}">${s.title}</h3>
                        ${s.html}
                    </div>`).join('')}
                    <p class="ed-help">Clan, Marketplace and Casino visibility are on <a href="${ACCOUNT_URL}" target="_blank" rel="noopener noreferrer">your Account page</a>.</p>
                </div>
                <div class="ed-foot">
                    ${draft.removed.length ? `<button type="button" class="ed-remind" data-do="note">Saving removes ${draft.removed.length} saved ${draft.removed.length === 1 ? 'choice' : 'choices'}</button>` : ''}
                    <div class="ed-error" role="alert"></div>
                    <div class="ed-actions">
                        <button type="button" class="ed-btn ed-preview" data-do="preview">Preview</button>
                        <button type="button" class="ed-btn" data-do="cancel">Cancel</button>
                        <button type="button" class="ed-btn ed-save" data-do="save">Save</button>
                    </div>
                </div>
            </section>
            <button type="button" class="ed-btn ed-save ed-back" data-do="edit" hidden>Back to editing</button>`;
    }

    function isUnlocked(preset) {
        return ProfileModel.unlocked(preset, data.donatorRank, catalogue);
    }

    function presetGroup({ kind, title, note, presets }, draft) {
        return `
            ${note ? `<p class="ed-note">${note}</p>` : ''}
            <div class="ed-swatches ed-kind-${kind}">
                ${swatch(kind, title, null, draft[kind] === null)}
                ${presets.map(p => swatch(kind, title, p, draft[kind] === p.id)).join('')}
            </div>`;
    }

    // `preset` null is the "None" swatch
    function swatch(kind, title, preset, picked) {
        const name = preset ? preset.name || preset.id : 'None';
        const locked = !!preset && !isUnlocked(preset);
        return `
            <div class="ed-swatch ${locked ? 'ed-locked' : ''}">
                <button type="button" class="ed-pick" data-kind="${kind}" data-id="${escapeHtml(preset ? preset.id : '')}"
                        aria-pressed="${picked}" ${locked ? 'disabled' : ''}>
                    ${sample(kind, preset)}
                    <span class="ed-name">${escapeHtml(name)}<span class="ed-sr"> ${title.toLowerCase()}</span></span>
                </button>
                ${locked ? lock(preset.rank, `${name} ${title.toLowerCase()}`) : ''}
            </div>`;
    }

    function rankName(rank) {
        const text = String(rank);
        return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
    }

    // Which rank opens something, as a link to where ranks are sold. rank-<name> gives it that rank's colours
    function lock(rawRank, what) {
        const rank = ProfileModel.rankKey(rawRank);
        const known = /^[A-Z]+$/.test(rank);
        return `
            <a class="ed-lock ${known ? `rank-${rank.toLowerCase()}` : ''}" href="${STORE_URL}" target="_blank" rel="noopener noreferrer">
                ${known ? `<img src="/shared/sprites/donator-ranks/${rank}.png" alt="">` : ''}
                <span><span class="ed-sr">${escapeHtml(what)}: </span>Unlocks at <strong>${escapeHtml(rankName(rank))}</strong></span>
            </a>`;
    }

    // A small piece of the real page wearing the preset, so presets.css draws it (see .ps-demo there)
    function sample(kind, preset) {
        const inside = {
            banner: () => (preset ? `<img class="ed-thumb" src="${escapeHtml(ProfileModel.bannerUrl(preset.image))}" alt="" loading="lazy">` : ''),
            theme: () => '<span class="ed-mini"></span>',
            frame: () => `<span class="profile-avatar-frame"><span class="ps-frame-art"></span>${avatar()}</span>`,
            nameStyle: () => `<span class="profile-username">${escapeHtml(data.username)}</span>`,
            pattern: () => '',
            effect: () => '',
        }[kind]();
        const back = `<span class="ps-backdrop">${kind === 'pattern' ? '<span class="ps-pattern"></span>' : ''}</span>`;
        const front = kind === 'effect' && preset ? '<span class="ps-particles"></span>' : '';
        const head = kind === 'pattern' || kind === 'effect' ? '' : `<span class="profile-header"><span class="profile-header-glow"></span>${inside}</span>`;
        return `<span class="ed-sample" data-own="${escapeHtml(preset ? ProfileModel.presetClass(preset.id) : '')}" data-sample="${kind}" aria-hidden="true">${back}${front}${head}</span>`;
    }

    // The player's own picture, as the header shows it (already the initial when it failed to load)
    function avatar() {
        const img = document.querySelector('#profile-root .profile-avatar img');
        const inner = img ? `<img src="${escapeHtml(img.src)}" alt="">` : escapeHtml((data.username || '?').charAt(0).toUpperCase());
        return `<span class="profile-avatar">${inner}</span>`;
    }

    // Every sample stands in the theme that is picked now, like the page itself; the themes show their own
    function dressSamples() {
        const theme = open.draft.theme ? ProfileModel.presetClass(open.draft.theme) : '';
        open.root.querySelectorAll('.ed-sample').forEach(el => {
            const classes = [el.dataset.own, el.dataset.sample === 'theme' ? '' : theme].filter(Boolean);
            el.className = ['ed-sample', 'ps-demo', ...classes].join(' ');
        });
    }

    // Only the groups in view move
    function stopUnseenMotion() {
        open.watcher = new IntersectionObserver(entries => {
            entries.forEach(e => e.target.classList.toggle('ed-still', !e.isIntersecting));
        }, { root: open.root.querySelector('.ed-body') });
        open.root.querySelectorAll('.ed-swatches').forEach(box => open.watcher.observe(box));
    }

    // The row of section buttons fades out on a side where there are more
    function fadeJump() {
        if (!open) return; // a scroll event can still arrive after the panel has closed
        const row = open.root.querySelector('.ed-jump');
        row.classList.toggle('ed-more-left', row.scrollLeft > 4);
        row.classList.toggle('ed-more-right', row.scrollLeft + row.clientWidth < row.scrollWidth - 4);
    }

    // === Showcase ===
    function showcaseGroup(draft) {
        const total = Math.max(draft.slots.length, ...Object.values(catalogue.showcaseSlots || {}).filter(Number.isFinite));
        const slots = Array.from({ length: total }, (_, i) => (i < draft.slots.length ? slot(i, draft.slots[i]) : lockedSlot(i)));
        return `
            <p class="ed-note">The stats at the top of your Overview.</p>
            <div class="ed-slots">${slots.join('')}</div>`;
    }

    function slot(index, picked) {
        return `
            <label class="ed-slot">
                <span class="ed-slot-n">${index + 1}<span class="ed-sr"> showcase slot</span></span>
                <select data-slot="${index}">
                    <option value="">Empty</option>
                    ${statGroups(picked).map(([label, options]) => `
                    <optgroup label="${label}">
                        ${options.map(o => `<option value="${escapeHtml(o.key)}" ${o.key === picked ? 'selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}
                    </optgroup>`).join('')}
                </select>
            </label>`;
    }

    function lockedSlot(index) {
        const rank = ProfileModel.slotRank(index, catalogue);
        return rank ? `<div class="ed-slot ed-slot-locked"><span class="ed-slot-n" aria-hidden="true">${index + 1}</span>${lock(rank, `Showcase slot ${index + 1}`)}</div>` : '';
    }

    function statGroups(picked) {
        // A stat without a value is not shown on the page, so say so before it is picked
        const option = (key, label) => ({ key, label: ProfileModel.showcase(key, data, SKILLS) ? label : `${label} (nothing yet)` });
        const fixed = (catalogue.showcaseKeys || []).filter(ProfileModel.showcaseLabel).map(key => option(key, ProfileModel.showcaseLabel(key)));
        const skills = SKILLS.map(s => option(`skill:${s.key}`, s.name));
        const bosses = (Profile.eco(data).bossKills || []).map(b => option(`boss:${b.key}`, b.name));
        const groups = [['Stats', fixed], ['Skills', skills], ['Bosses', bosses]];

        // A saved pick that is on none of the lists (its boss kills could not be read just now, say) stays picked
        if (picked && !groups.some(([, options]) => options.some(o => o.key === picked))) {
            groups.push(['Saved', [option(picked, ProfileModel.statName(picked))]]);
        }
        return groups.filter(([, options]) => options.length);
    }

    // A stat can be in one slot only: the other slots cannot pick it
    function lockTakenStats() {
        open.root.querySelectorAll('select[data-slot]').forEach(select => {
            const others = open.draft.slots.filter((key, i) => key && i !== Number(select.dataset.slot));
            [...select.options].forEach(o => { o.disabled = others.includes(o.value); });
        });
    }

    // === Using it ===
    function onClick(e) {
        if (e.target.classList.contains('ed-backdrop')) { cancel(); return; }
        const button = e.target.closest('button');
        if (!button) return;
        if (button.dataset.kind) pick(button);
        else if (button.dataset.jump) reveal(`[data-group="${button.dataset.jump}"]`);
        else if (button.dataset.do === 'cancel') cancel();
        else if (button.dataset.do === 'save') save();
        else if (button.dataset.do === 'preview') setPreview(true);
        else if (button.dataset.do === 'edit') setPreview(false);
        else if (button.dataset.do === 'note') reveal('.ed-removed');
        else if (button.dataset.do === 'login') openLogin();
    }

    function pick(button) {
        const { kind, id } = button.dataset;
        ProfileModel.changePreset(open.draft, kind, id || null);
        open.root.querySelectorAll(`.ed-pick[data-kind="${kind}"]`).forEach(b => b.setAttribute('aria-pressed', String(b === button)));
        if (kind === 'theme') dressSamples();
        showDraft();
    }

    function onChange(e) {
        const { slot: index } = e.target.dataset;
        if (index === undefined) return;
        ProfileModel.changeStat(open.draft, index, e.target.value);
        open.showcaseShown = true;
        lockTakenStats();
        showDraft();
        if (ProfileModel.parseTab(window.location.hash) !== 'overview') window.location.hash = 'overview'; // where the stats are
    }

    function showDraft() {
        showError('');
        const style = ProfileModel.styleBody(open.draft);
        if (style) showStyle(style, open.showcaseShown);
    }

    function reveal(selector) {
        const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        open.root.querySelector(selector).scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
    }

    // Small screens: the panel covers the page, so it can step aside
    function setPreview(on) {
        open.panel.hidden = on;
        const back = open.root.querySelector('.ed-back');
        back.hidden = !on;
        open.root.classList.toggle('ed-previewing', on);
        if (on) {
            window.scrollTo(0, 0);
            back.focus();
        } else {
            fadeJump();
            open.root.querySelector('.ed-preview').focus();
        }
    }

    function loginWindowOpen() {
        const modal = document.getElementById('nav-login-modal');
        return !!modal && modal.classList.contains('active');
    }

    // Can take the focus now (a fixed element has no offsetParent, hence the rectangles)
    function usableNow(el) {
        return !el.disabled && el.getClientRects().length > 0 && !el.closest('[inert]');
    }

    function onKey(e) {
        if (loginWindowOpen()) return; // it is on top and has its own keys
        if (e.key === 'Escape') {
            e.preventDefault();
            if (open.panel.hidden) setPreview(false);
            else cancel();
        } else if (e.key === 'Tab') {
            const stops = [...open.root.querySelectorAll('button, a[href], select')].filter(usableNow);
            const at = stops.indexOf(document.activeElement);
            const last = stops.length - 1;
            // From outside, or past an end: go round. Everything between is the browser's own order
            const inside = open.panel.contains(document.activeElement);
            if (e.shiftKey ? at <= 0 : at === last || !inside) {
                e.preventDefault();
                stops[e.shiftKey ? last : 0].focus();
            }
        }
    }

    // === Saving ===
    const LOGIN_AGAIN = 'You are not logged in any more. Log in again, then save.';
    const NO_CONNECTION = "Can't reach the server. Check your connection and try again.";
    const SERVER_TROUBLE = "The server couldn't save your profile. Try again in a minute.";

    async function save() {
        if (open.saving) return;
        const body = ProfileModel.styleBody(open.draft);
        if (!body) { showError('Pick each stat only once.'); return; }
        // Also when someone else has logged in since, in another tab: this must not become their style
        if (!Profile.isOwner(data)) { askToLogIn(); return; }

        setSaving(true);
        const answer = await send(body);
        setSaving(false);

        if (answer.style) {
            if (Number.isFinite(answer.showcaseSlots)) data.showcaseSlots = answer.showcaseSlots;
            delete data.styleHidden; // the save took those choices away
            showStyle(answer.style, true);
            close();
            showToast('Profile saved!', 'success');
        } else if (answer.loginAgain) {
            askToLogIn();
        } else {
            showError(answer.error);
        }
    }

    // { style, showcaseSlots } as the Hub saved them, or { loginAgain }, or { error: what to tell the player }
    async function send(body) {
        let res;
        try {
            res = await fetch(`${Profile.API_BASE}/api/v1/profile/style`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${Auth.getToken()}` },
                body: JSON.stringify(body),
                signal: AbortSignal.timeout(SAVE_TIMEOUT),
            });
        } catch (err) {
            console.warn('Saving the profile style failed:', err);
            return { error: NO_CONNECTION };
        }
        const result = await res.json().catch(() => null) || {};
        if (res.ok && result.success && result.style) return { style: result.style, showcaseSlots: result.showcaseSlots };
        if (res.status === 401) return { loginAgain: true };
        if (res.ok || res.status >= 500) return { error: SERVER_TROUBLE };
        return { error: typeof result.message === 'string' && result.message ? result.message : SERVER_TROUBLE };
    }

    function setSaving(saving) {
        open.saving = saving;
        open.panel.querySelector('.ed-body').inert = saving;
        open.panel.setAttribute('aria-busy', String(saving));
        const button = open.panel.querySelector('.ed-save');
        button.textContent = saving ? 'Saving...' : 'Save';
        open.panel.querySelectorAll('.ed-foot button, .ed-close').forEach(b => b.setAttribute('aria-disabled', String(saving)));
        if (saving) showError('');
    }

    function showError(message, withLogin) {
        const box = open.root.querySelector('.ed-error');
        box.textContent = message;
        if (withLogin) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'ed-btn';
            button.dataset.do = 'login';
            button.textContent = 'Log in';
            box.append(button);
        }
    }

    function askToLogIn() {
        showError(LOGIN_AGAIN, true);
        openLogin();
    }

    // The navbar has no Log In button while it still thinks the player is logged in, and then openLogin() does nothing
    function openLogin() {
        keep();
        ElderosNav.openLogin();
        if (!loginWindowOpen()) document.getElementById('nav-login-modal')?.classList.add('active');
        document.getElementById('nav-login-username')?.focus();
    }

    return { init };
})();
