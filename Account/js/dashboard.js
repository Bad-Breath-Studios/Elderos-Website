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

    function renderAccount(a) {
        $('logged-out').hidden = true;
        $('logged-in').hidden = false;

        $('acc-username').textContent = a.username || '—';
        $('acc-email').textContent = a.email || '—';
        $('acc-created').textContent = Account.fmtDate(a.createdAt);
        $('acc-last-login').textContent = Account.fmtDate(a.lastLoginAt);
        $('acc-balance').textContent = Account.fmtNumber(a.eldercoins_balance);
        $('acc-rank').textContent = a.donatorRank && a.donatorRank !== 'none' ? a.donatorRank : 'None';
        $('acc-2fa').textContent = a.twoFactorEnabled ? 'On' : 'Off';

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

        if (a.discordId) {
            $('discord-unlinked').hidden = true;
            $('discord-linked').hidden = false;
            $('discord-name').textContent = a.discordUsername || 'Discord account';
            const avatar = $('discord-avatar');
            if (a.discordAvatarHash) {
                avatar.src = 'https://cdn.discordapp.com/avatars/' + encodeURIComponent(a.discordId) + '/'
                    + encodeURIComponent(a.discordAvatarHash) + '.png?size=64';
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

    function adoptAccount(account) {
        if (!account) return;
        Auth.storeLogin(Auth.getToken(), account);
        renderAccount(account);
    }

    function bindActions() {
        $('login-btn').addEventListener('click', () => Account.openLogin());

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
        if (cached) renderAccount(cached);
        try {
            renderAccount(await Account.refreshAccount());
        } catch (ex) {
            if (ex.code === 'session_expired') return;
            if (!cached) renderAccount({});
            Account.show($('load-error'), ex.message);
        }
    });
})();
