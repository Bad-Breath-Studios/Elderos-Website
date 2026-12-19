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

            const data = await Account.api('/api/auth/register', { body });
            Auth.storeLogin(data.token, data.account);
            window.location.assign('/');
        });
    });
})();
