/*
 * account.elderos.io/ — the "Refer a friend" panel and the welcome window shown once after registering.
 * Needs account.js (Account) and referral-model.js (ReferralModel) loaded first.
 * Every string from the Hub is written with textContent; nothing is parsed as HTML.
 */
const Referrals = (() => {
    'use strict';

    const WELCOME_KEY = 'elderos_welcome';
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const ICON_VOTE = ['m9 11 3 3 8-8', 'M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9'];
    const ICON_TIME = ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 7v5l3 2'];
    const ICON_TOP = ['M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z', 'M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3'];

    const $ = (id) => document.getElementById(id);
    const M = ReferralModel;
    let lastFocus = null;

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function icon(paths) {
        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        paths.forEach((d) => {
            const path = document.createElementNS(SVG_NS, 'path');
            path.setAttribute('d', d);
            svg.appendChild(path);
        });
        return svg;
    }

    // === The ladder of rewards ===

    function renderLadder(box, rules, withIcons) {
        box.textContent = '';
        const list = rules.milestones || [];
        list.forEach((m, i) => {
            const step = el('div', 'rf-step rf-c-' + M.milestoneColour(i));
            if (withIcons) {
                step.appendChild(icon(m.kind !== 'votes' ? ICON_TIME : i === list.length - 1 ? ICON_TOP : ICON_VOTE));
            }
            step.appendChild(el('span', '', M.milestoneLabel(m, !withIcons)));
            step.appendChild(el('b', '', M.money(m.boostCents)));
            step.appendChild(el('small', '', 'rank boost'));
            box.appendChild(step);
        });
    }

    // === The panel ===

    function renderRank(rank) {
        const box = $('rf-rank');
        box.textContent = '';
        const shown = !!(rank && (rank.name || rank.nextName));
        $('rf-rank-box').hidden = !shown;
        if (!shown) return;

        const img = (id) => {
            const src = M.rankIcon(id);
            if (!src) return;
            const i = el('img', 'rf-px');
            i.alt = '';
            i.src = src;
            box.appendChild(i);
        };
        img(rank.id);
        box.appendChild(el('span', '', rank.name || 'None yet'));
        if (!rank.nextName) return;
        const bar = el('div', 'rf-bar');
        const fill = el('i');
        fill.style.width = Math.min(100, Math.max(0, Number(rank.percent) || 0)) + '%';
        bar.appendChild(fill);
        box.appendChild(bar);
        img(rank.nextId);
        box.appendChild(el('small', '', M.money(rank.toGoCents) + ' to ' + rank.nextName));
    }

    function friendRow(friend, rules) {
        const kind = M.friendKind(friend, rules);
        const row = el('div', 'rf-friend rf-friend--' + kind);

        const who = el('div', 'rf-who');
        who.appendChild(el('b', '', friend.name));
        who.appendChild(el('small', '', M.friendLine(friend)));
        row.appendChild(who);

        const earn = el('div', 'rf-earn');
        if (kind === 'review') {
            row.appendChild(el('div', 'rf-wait', 'Being checked by staff. Rewards are on hold until then.'));
            earn.textContent = M.money(friend.earnedCents);
            earn.appendChild(el('small', '', 'earned'));
        } else if (kind === 'cancelled') {
            row.appendChild(el('div', 'rf-wait', 'This referral does not count.'));
            earn.textContent = '\u2014';
        } else if (kind === 'waiting') {
            const wait = el('div', 'rf-wait');
            const need = M.hours(rules.minMinutesPlayed);
            wait.appendChild(document.createTextNode('Rewards start once ' + friend.name + ' has played '));
            wait.appendChild(el('b', '', need + ' hours'));
            wait.appendChild(document.createTextNode(friend.waitingCents > 0
                ? '. What they have reached is saved and pays out then.'
                : '. Their votes already count.'));
            const mini = el('div', 'rf-mini');
            const fill = el('i');
            fill.style.width = M.waitingPercent(friend, rules) + '%';
            mini.appendChild(fill);
            wait.appendChild(mini);
            row.appendChild(wait);
            earn.textContent = M.money(friend.waitingCents);
            earn.appendChild(el('small', '', 'waiting'));
        } else {
            const dots = el('div', 'rf-dots');
            M.pills(rules.milestones || [], friend).forEach((p) => {
                dots.appendChild(el('span', 'rf-dot rf-dot--' + p.state, p.label));
            });
            row.appendChild(dots);
            earn.textContent = M.money(friend.earnedCents);
            earn.appendChild(el('small', '', 'earned'));
        }
        row.appendChild(earn);
        return row;
    }

    function renderInvited(box, form, data) {
        const by = data.referredBy;
        box.hidden = !by;
        form.hidden = !!by || !data.canNameReferrer;
        if (!by) return;
        box.textContent = '';
        box.appendChild(document.createTextNode('You were invited by '));
        box.appendChild(el('b', '', by.name));
        box.appendChild(document.createTextNode(by.status === 'active'
            ? '. You both earn as you vote and play: ' + M.money(by.earnedCents) + ' so far.'
            : '.'));
    }

    function render(data) {
        const rules = data.rules || {};
        $('rf-link-text').textContent = M.linkLabel(data.code);
        $('rf-copy').dataset.link = M.link(data.code);
        $('rf-joined').textContent = Account.fmtNumber(data.friendsJoined || 0);
        $('rf-boost').textContent = M.money(data.boostCents);
        renderRank(data.rank);
        renderLadder($('rf-ladder'), rules, true);
        renderLadder($('rf-welcome-ladder'), rules, false);
        renderInvited($('rf-invited'), $('rf-name-form'), data);
        renderInvited($('rf-welcome-invited'), $('rf-welcome-form'), data);

        const list = $('rf-friends');
        list.textContent = '';
        const friends = Array.isArray(data.friends) ? data.friends : [];
        friends.forEach((f) => list.appendChild(friendRow(f, rules)));
        if (!friends.length) {
            list.appendChild(el('p', 'rf-empty', 'No friends yet. Share your link and they show up here as soon as they register.'));
        }

        $('rf-fine').textContent = 'Boosts count toward your donator rank, up to ' + (rules.capRank || 'a set rank')
            + '. A friend counts when they register with your link or enter your name in their first '
            + (rules.nameWindowDays === 7 ? 'week' : (rules.nameWindowDays || 7) + ' days')
            + '. Accounts on the same device or network do not earn from each other.';
        $('referrals').hidden = false;
    }

    // === Actions ===

    async function copyLink(button) {
        const link = button.dataset.link || '';
        let done = false;
        try {
            await navigator.clipboard.writeText(link);
            done = true;
        } catch (e) {
            // Older browsers and pages without clipboard permission: select the text instead
            const range = document.createRange();
            range.selectNodeContents($('rf-link-text'));
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
        }
        button.textContent = done ? 'Copied' : 'Press Ctrl+C';
        setTimeout(() => { button.textContent = 'Copy link'; }, 2000);
    }

    function bindNameForm(form) {
        Account.bindForm(form, async () => {
            const name = M.cleanName(Account.value(form, 'name'));
            if (!name) Account.fail("Enter your friend's username.");
            render(await Account.api('/api/auth/referrals/name', { auth: true, body: { name } }));
        });
    }

    // === The welcome window ===

    function closeWelcome() {
        $('rf-welcome').hidden = true;
        document.removeEventListener('keydown', welcomeKey);
        if (lastFocus && lastFocus.isConnected) lastFocus.focus();
    }

    function welcomeKey(e) {
        if (e.key === 'Escape') {
            closeWelcome();
            return;
        }
        if (e.key !== 'Tab') return;
        // Keep the focus inside the window
        const nodes = Array.from($('rf-welcome').querySelectorAll('button, input'))
            .filter((n) => !n.closest('[hidden]') && !n.disabled);
        if (!nodes.length) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
        }
    }

    function openWelcome(username) {
        $('rf-welcome-name').textContent = username || 'adventurer';
        lastFocus = document.activeElement;
        $('rf-welcome').hidden = false;
        document.addEventListener('keydown', welcomeKey);
        $('rf-welcome-go').focus();
    }

    /** register.js calls this right before it sends the new player to the dashboard. */
    function markWelcome() {
        try {
            sessionStorage.setItem(WELCOME_KEY, '1');
        } catch (e) { /* private mode: no window, the panel is still there */ }
    }

    function takeWelcome() {
        try {
            const set = sessionStorage.getItem(WELCOME_KEY) === '1';
            sessionStorage.removeItem(WELCOME_KEY);
            return set;
        } catch (e) {
            return false;
        }
    }

    function bind() {
        $('rf-copy').addEventListener('click', (e) => copyLink(e.currentTarget));
        bindNameForm($('rf-name-form'));
        bindNameForm($('rf-welcome-form'));
        $('rf-welcome-close').addEventListener('click', closeWelcome);
        $('rf-welcome').addEventListener('click', (e) => {
            if (e.target === e.currentTarget) closeWelcome();
        });
        $('rf-welcome-go').addEventListener('click', () => {
            closeWelcome();
            $('referrals').scrollIntoView({ block: 'start', behavior: 'smooth' });
            $('rf-copy').focus({ preventScroll: true });
        });
    }

    /**
     * Loads the panel for the logged-in account. A Hub without the feature (or a failed call) leaves the panel
     * hidden: the rest of the page does not depend on it.
     */
    async function load(username) {
        const welcome = takeWelcome();
        try {
            render(await Account.api('/api/auth/referrals', { method: 'GET', auth: true }));
        } catch (ex) {
            return;
        }
        if (welcome) openWelcome(username);
    }

    return { bind, load, markWelcome };
})();
