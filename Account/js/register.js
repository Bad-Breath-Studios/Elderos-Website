/* account.elderos.io/register — create an account, then log straight in. */
(function () {
    'use strict';

    Account.onReady(() => {
        if (Auth.isLoggedIn()) {
            window.location.replace('/');
            return;
        }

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
