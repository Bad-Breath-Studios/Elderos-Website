/* account.elderos.io/ — account details, password, display name, Discord, link result banner. */
(function () {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

    const DISCORD_RESULTS = {
        linked: {
            state: 'success',
            title: 'Discord linked',
            message: 'Your Discord account is now linked to your Elderos account.',
        },
        cancelled: {
            state: 'neutral',
            title: 'Linking cancelled',
            message: "You didn't approve the request on Discord, so nothing was changed.",
        },
    };

    // Same wording as Home/js/discord-result.js
    const DISCORD_ERRORS = {
        expired: 'This linking request has expired or was already used. Requests are valid for 10 minutes and can only be used once.',
        already_linked: 'That Discord account is already linked to a different Elderos account. Unlink it from that account first, or sign in to Discord with a different account.',
        discord_unavailable: "We couldn't reach Discord to confirm your account. Please try again in a few minutes.",
        invalid_request: 'The response from Discord was incomplete.',
        internal: 'Something went wrong on our side.',
    };

    function showDiscordResult() {
        const params = new URLSearchParams(window.location.search);
        const status = params.get('discord');
        if (!status) return;

        let result = null;
        if (has(DISCORD_RESULTS, status)) {
            result = DISCORD_RESULTS[status];
        } else if (status === 'error') {
            const reason = params.get('reason');
            result = {
                state: 'error',
                title: 'Linking failed',
                message: has(DISCORD_ERRORS, reason) ? DISCORD_ERRORS[reason] : DISCORD_ERRORS.internal,
            };
        }

        if (result) {
            const banner = $('discord-banner');
            banner.dataset.state = result.state;
            $('discord-banner-title').textContent = result.title;
            $('discord-banner-message').textContent = result.message;
            banner.hidden = false;
        }
        history.replaceState(null, '', window.location.pathname);
    }

    function renderLoggedOut() {
        $('logged-in').hidden = true;
        $('logged-out').hidden = false;
    }

    const STAFF_ROLES = ['OWNER', 'CO_OWNER', 'DEVELOPER', 'MANAGER', 'ADMINISTRATOR', 'HEAD_MODERATOR', 'MODERATOR', 'SUPPORT'];
    const SNOWFLAKE = /^\d{5,25}$/;
    const AVATAR_HASH = /^(a_)?[0-9a-f]{32}$/;

    function titleCase(text) {
        return String(text).toLowerCase().replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    }

    function fmtDay(v) {
        const n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v;
        const d = v === null || v === undefined || v === '' ? null : new Date(n);
        return d && !isNaN(d.getTime()) ? d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : '—';
    }

    function discordAvatarUrl(a, size) {
        if (!a.discordId || !a.discordAvatarHash) return null;
        if (!SNOWFLAKE.test(String(a.discordId)) || !AVATAR_HASH.test(String(a.discordAvatarHash))) return null;
        return 'https://cdn.discordapp.com/avatars/' + a.discordId + '/' + a.discordAvatarHash + '.png?size=' + size;
    }

    function renderAvatar(a) {
        const box = $('hero-avatar');
        box.textContent = '';
        const initial = (a.username || '?').charAt(0).toUpperCase();
        const url = discordAvatarUrl(a, 128);
        if (!url) {
            box.textContent = initial;
            return;
        }
        const img = document.createElement('img');
        img.alt = '';
        img.src = url;
        img.addEventListener('error', () => { box.textContent = initial; });
        box.appendChild(img);
    }

    function chip(text, kind) {
        const span = document.createElement('span');
        span.className = 'chip chip--' + kind;
        span.textContent = text;
        return span;
    }

    function renderChips(a) {
        const chips = $('acc-chips');
        chips.textContent = '';
        const role = a.staffRole ? String(a.staffRole).toUpperCase() : '';
        if (STAFF_ROLES.includes(role)) chips.appendChild(chip(titleCase(role), role));
        if (a.donatorRank && String(a.donatorRank).toLowerCase() !== 'none') {
            chips.appendChild(chip(titleCase(a.donatorRank) + ' donator', 'donator'));
        }
    }

    function renderTwoFactor(on) {
        $('acc-2fa').textContent = on ? 'On' : 'Off';
        $('acc-2fa-dot').dataset.on = String(on);
        $('acc-2fa-link').textContent = (on ? 'Manage' : 'Set up') + ' \u2192';
        TwoFactor.render(on);
    }

    function renderAccount(a) {
        $('logged-out').hidden = true;
        $('logged-in').hidden = false;

        $('acc-username').textContent = a.username || 'Adventurer';
        $('acc-email').textContent = a.email || '—';
        $('acc-created').textContent = fmtDay(a.createdAt);
        $('acc-last-login').textContent = Account.fmtDate(a.lastLoginAt);
        $('acc-balance').textContent = Account.fmtNumber(a.eldercoins_balance);
        $('profile-link').href = 'https://adventurers.elderos.io/' + encodeURIComponent(a.username || '');
        renderAvatar(a);
        renderChips(a);
        renderTwoFactor(!!a.twoFactorEnabled);

        $('name-cost').textContent = Account.fmtNumber(a.nameChangeCost || 5000);
        if (a.nameChangeCooldownExpiresAt) {
            Account.show($('name-cooldown'), 'You can change your display name again after ' + Account.fmtDate(a.nameChangeCooldownExpiresAt) + '.');
        } else {
            Account.hide($('name-cooldown'));
        }
        if (a.previousDisplayName) {
            $('name-revert-name').textContent = a.previousDisplayName;
            $('name-revert').hidden = false;
        } else {
            $('name-revert').hidden = true;
        }

        renderMarket(a);
        renderCasino(a);
        renderClan(a);

        if (a.discordId) {
            $('discord-unlinked').hidden = true;
            $('discord-linked').hidden = false;
            $('discord-name').textContent = a.discordUsername || 'Discord account';
            const avatar = $('discord-avatar');
            const url = discordAvatarUrl(a, 64);
            if (url) {
                avatar.src = url;
                avatar.hidden = false;
            } else {
                avatar.removeAttribute('src');
                avatar.hidden = true;
            }
        } else {
            $('discord-linked').hidden = true;
            $('discord-unlinked').hidden = false;
        }
    }

    // Hidden until the Hub knows the setting
    function renderMarket(a) {
        const known = typeof a.marketPublic === 'boolean';
        $('market-setting').hidden = !known;
        if (!known) return;
        $('market-public').checked = a.marketPublic;
        $('market-public-note').textContent = a.marketPublic ? 'Everyone can see them.' : 'Only you can see them.';
    }

    function renderCasino(a) {
        const known = typeof a.casinoPublic === 'boolean';
        $('casino-setting').hidden = !known;
        if (!known) return;
        $('casino-public').checked = a.casinoPublic;
        $('casino-public-note').textContent = a.casinoPublic ? 'Everyone can see it.' : 'Only you can see it.';
    }

    // Unlike the two above, a Hub that doesn't send the setting yet counts as public
    function renderClan(a) {
        const shown = a.clanPublic !== false;
        $('clan-setting').hidden = !a.username; // no account loaded
        $('clan-public').checked = shown;
        $('clan-public-note').textContent = shown
            ? 'Your clan, tag and rank show in your profile header.'
            : 'Hidden from others. You still see it on your own profile.';
    }

    function bindVisibility(part) {
        $(`${part}-public`).addEventListener('change', async (e) => {
            const box = e.currentTarget;
            const wanted = box.checked;
            Account.hide($(`${part}-error`));
            box.disabled = true;
            try {
                const data = await Account.api(`/api/auth/${part}-visibility`, { auth: true, body: { public: wanted } });
                adoptAccount(data.account);
            } catch (ex) {
                box.checked = !wanted;
                if (ex.code !== 'session_expired') Account.show($(`${part}-error`), ex.message);
            } finally {
                box.disabled = false;
            }
        });
    }

    // #security / #two-factor (the old /security page redirects here): the section only exists
    // once the account is shown, after the browser's own jump to the hash.
    function scrollToHash() {
        const id = window.location.hash.slice(1);
        const target = /^[a-z-]+$/.test(id) ? document.getElementById(id) : null;
        if (target && !target.closest('[hidden]')) target.scrollIntoView({ block: 'start' });
    }

    function adoptAccount(account) {
        if (!account) return;
        Auth.storeLogin(Auth.getToken(), account);
        renderAccount(account);
    }

    function bindActions() {
        $('login-btn').addEventListener('click', () => Account.openLogin());
        TwoFactor.init(adoptAccount);

        Account.bindForm($('password-form'), async (form) => {
            const currentPassword = Account.value(form, 'currentPassword');
            const newPassword = Account.value(form, 'newPassword');
            if (!currentPassword) Account.fail('Current password is required');
            Account.fail(Account.checkNewPassword(newPassword, Account.value(form, 'confirm')));
            await Account.api('/api/auth/change-password', { auth: true, body: { currentPassword, newPassword } });
            form.reset();
            return 'Password changed.';
        });

        Account.bindForm($('name-form'), async (form) => {
            const newName = Account.value(form, 'newName').trim();
            if (!newName) Account.fail('Enter a new display name');
            const data = await Account.api('/api/auth/change-display-name', { auth: true, body: { newName } });
            adoptAccount(data.account);
            form.reset();
            return data.message || 'Display name changed.';
        });

        $('name-revert-btn').addEventListener('click', (e) => {
            Account.runButton(e.currentTarget, $('name-error'), async () => {
                const data = await Account.api('/api/auth/revert-display-name', { auth: true });
                adoptAccount(data.account);
                Account.show($('name-success'), data.message || 'Display name reverted.');
            });
        });

        bindVisibility('market');
        bindVisibility('casino');
        bindVisibility('clan');
        Referrals.bind();

        $('discord-link-btn').addEventListener('click', (e) => {
            Account.runButton(e.currentTarget, $('discord-error'), async () => {
                const data = await Account.api('/api/auth/discord/authorize', { auth: true });
                if (typeof data.url !== 'string' || !data.url.startsWith('https://discord.com/')) {
                    Account.fail('Discord linking is unavailable right now. Please try again later.');
                }
                window.location.assign(data.url);
            });
        });

        $('discord-unlink-btn').addEventListener('click', (e) => {
            Account.runButton(e.currentTarget, $('discord-error'), async () => {
                const data = await Account.api('/api/auth/discord/unlink', { auth: true });
                adoptAccount(data.account);
            });
        });
    }

    Account.onReady(async () => {
        showDiscordResult();
        if (Account.takeSessionExpiredFlag()) $('session-banner').hidden = false;
        bindActions();

        if (!Auth.isLoggedIn()) {
            renderLoggedOut();
            return;
        }

        const cached = Auth.getUser();
        if (cached) {
            renderAccount(cached);
            scrollToHash();
        }
        try {
            renderAccount(await Account.refreshAccount());
        } catch (ex) {
            if (ex.code === 'session_expired') return;
            if (!cached) renderAccount({});
            Account.show($('load-error'), ex.message);
        }
        if (!cached) scrollToHash();
        const user = Auth.getUser();
        await Referrals.load(user ? user.username : '');
        if (window.location.hash === '#referrals') scrollToHash();
    });
})();
