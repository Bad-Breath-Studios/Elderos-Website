/* account.elderos.io/register — create an account, then log straight in. */
(function () {
    'use strict';

    Account.onReady(() => {
        if (Auth.isLoggedIn()) {
            window.location.replace('/');
            return;
        }

        // Registration can be closed by the owner (staff panel). navbar.js remembers the last
        // answer in a cookie, so the notice shows at once; the Hub's answer then confirms it.
        const showClosed = (closed) => {
            document.getElementById('register-closed').hidden = !closed;
            document.getElementById('register-card').hidden = closed;
            document.getElementById('register-sub').hidden = closed;
        };
        showClosed(/(?:^|;\s*)elderos_reg_closed=1(?:;|$)/.test(document.cookie));
        fetch('https://api.elderos.io/api/v1/public/site-status')
            .then((r) => r.json())
            .then((d) => showClosed(d.registrationOpen === false))
            .catch(() => undefined);

        const getCaptchaToken = Account.setupCaptcha(document.getElementById('captcha'));

        // A friend's link: /register?ref=<their name>. Shown, so the player sees who gets the credit.
        const ref = ReferralModel.refFromSearch(window.location.search);
        if (ref) {
            const note = document.getElementById('register-ref');
            document.getElementById('register-ref-name').textContent = ref;
            note.hidden = false;
        }

        Account.bindForm(document.getElementById('register-form'), async (form) => {
            const username = Account.value(form, 'username').trim();
            const email = Account.value(form, 'email').trim();
            const password = Account.value(form, 'password');
            const confirm = Account.value(form, 'confirm');

            Account.fail(Account.checkUsername(username)
                || Account.checkEmail(email)
                || Account.checkNewPassword(password, confirm));

            const body = { username, email, password };
            const token = getCaptchaToken();
            if (token) body.turnstileToken = token;

            if (ref) body.ref = ref;

            // The advert link that brought this visitor (navbar.js remembers it)
            const source = /(?:^|;\s*)elderos_src=([a-z0-9][a-z0-9_-]{0,31})(?:;|$)/.exec(document.cookie);
            if (source) body.source = source[1];

            const data = await Account.api('/api/auth/register', { body });
            Auth.storeLogin(data.token, data.account);
            Referrals.markWelcome();
            // One account per click: a second one made here later is not the advert's work
            document.cookie = 'elderos_src=; max-age=0; path=/'
                + (window.location.hostname.endsWith('elderos.io') ? '; domain=.elderos.io; secure' : '');
            window.location.assign('/');
        });
    });
})();
