/* account.elderos.io/forgot-password — reset by emailed code or by authenticator code. */
(function () {
    'use strict';

    const $ = (id) => document.getElementById(id);

    function selectMethod(method) {
        const email = method === 'email';
        $('method-email').setAttribute('aria-selected', String(email));
        $('method-2fa').setAttribute('aria-selected', String(!email));
        $('email-method').hidden = !email;
        $('totp-method').hidden = email;
    }

    function done() {
        $('reset-forms').hidden = true;
        $('reset-done').hidden = false;
    }

    Account.onReady(() => {
        const getCaptchaToken = Account.setupCaptcha($('captcha'));

        $('method-email').addEventListener('click', () => selectMethod('email'));
        $('method-2fa').addEventListener('click', () => selectMethod('2fa'));

        Account.bindForm($('email-request-form'), async (form) => {
            const email = Account.value(form, 'email').trim();
            Account.fail(Account.checkEmail(email));
            const body = { email };
            const token = getCaptchaToken();
            if (token) body.turnstileToken = token;
            const data = await Account.api('/api/auth/forgot-password', { body });
            $('fp-reset-email').value = email;
            $('fp-code').focus();
            return data.message || 'If an account with that email exists, a reset code has been sent.';
        });

        Account.bindForm($('email-reset-form'), async (form) => {
            const email = Account.value(form, 'email').trim();
            const code = Account.value(form, 'code').trim();
            const newPassword = Account.value(form, 'newPassword');
            Account.fail(Account.checkEmail(email));
            if (!/^\d{6}$/.test(code)) Account.fail('Enter the 6-digit code from the email');
            Account.fail(Account.checkNewPassword(newPassword, Account.value(form, 'confirm')));
            await Account.api('/api/auth/reset-password', { body: { email, code, newPassword } });
            done();
        });

        Account.bindForm($('totp-reset-form'), async (form) => {
            const username = Account.value(form, 'username').trim();
            const totpCode = Account.value(form, 'code').trim();
            const newPassword = Account.value(form, 'newPassword');
            if (!username) Account.fail('Username is required');
            if (!/^\d{6}$/.test(totpCode)) Account.fail('Enter the 6-digit code from your authenticator app');
            Account.fail(Account.checkNewPassword(newPassword, Account.value(form, 'confirm')));
            await Account.api('/api/auth/reset-password-2fa', { body: { username, totpCode, newPassword } });
            done();
        });

        $('reset-login-btn').addEventListener('click', () => {
            if (Auth.isLoggedIn()) {
                window.location.assign('/');
            } else {
                Account.openLogin();
            }
        });
    });
})();
