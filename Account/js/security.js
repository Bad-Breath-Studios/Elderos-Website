/* account.elderos.io/security — set up, disable and refresh backup codes for 2FA. */
(function () {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const SECTIONS = ['tfa-off', 'tfa-setup', 'tfa-backup', 'tfa-on'];
    let backupCodes = [];

    function only(id) {
        SECTIONS.forEach((s) => { $(s).hidden = s !== id; });
    }

    function render(account) {
        only(account && account.twoFactorEnabled ? 'tfa-on' : 'tfa-off');
    }

    function code(form) {
        const c = Account.value(form, 'code').trim();
        if (!/^\d{6}$/.test(c)) Account.fail('Enter the 6-digit code from your authenticator app');
        return c;
    }

    function showBackupCodes(codes) {
        backupCodes = Array.isArray(codes) ? codes.map(String) : [];
        const list = $('backup-list');
        list.textContent = '';
        backupCodes.forEach((c) => {
            const li = document.createElement('li');
            li.textContent = c;
            list.appendChild(li);
        });
        $('backup-copy-btn').textContent = 'Copy';
        only('tfa-backup');
    }

    async function refresh() {
        const account = await Account.refreshAccount();
        return account;
    }

    Account.onReady(async () => {
        if (!Auth.isLoggedIn()) {
            window.location.replace('/');
            return;
        }

        $('tfa-setup-btn').addEventListener('click', (e) => {
            Account.runButton(e.currentTarget, $('tfa-off-error'), async () => {
                const data = await Account.api('/api/auth/2fa/setup', { auth: true });
                const qr = $('tfa-qr');
                if (typeof data.qrCodeSvg === 'string' && data.qrCodeSvg.startsWith('<svg')) {
                    qr.src = 'data:image/svg+xml;base64,' + btoa(data.qrCodeSvg);
                    qr.hidden = false;
                } else {
                    qr.removeAttribute('src');
                    qr.hidden = true;
                }
                $('tfa-secret').textContent = String(data.secret || '').replace(/(.{4})/g, '$1 ').trim();
                $('tfa-verify-form').reset();
                only('tfa-setup');
                $('tfa-code').focus();
            });
        });

        $('tfa-cancel-btn').addEventListener('click', () => only('tfa-off'));

        Account.bindForm($('tfa-verify-form'), async (form) => {
            const data = await Account.api('/api/auth/2fa/verify-setup', { auth: true, body: { code: code(form) } });
            showBackupCodes(data.backupCodes);
            try { await refresh(); } catch (ex) { /* codes are already on screen; Done falls back to the cached user */ }
        });

        Account.bindForm($('tfa-regen-form'), async (form) => {
            const data = await Account.api('/api/auth/2fa/backup-codes', { auth: true, body: { code: code(form) } });
            form.reset();
            showBackupCodes(data.backupCodes);
        });

        Account.bindForm($('tfa-disable-form'), async (form) => {
            await Account.api('/api/auth/2fa/disable', { auth: true, body: { code: code(form) } });
            form.reset();
            try {
                render(await refresh());
            } catch (ex) {
                render({ twoFactorEnabled: false });
            }
            Account.show($('tfa-status'), 'Two-factor authentication is now off.');
        });

        $('backup-copy-btn').addEventListener('click', async (e) => {
            const button = e.currentTarget;
            try {
                await navigator.clipboard.writeText(backupCodes.join('\n'));
                button.textContent = 'Copied';
            } catch (ex) {
                button.textContent = 'Copy failed — select the codes instead';
            }
        });

        $('backup-download-btn').addEventListener('click', () => {
            const text = 'Elderos backup codes\nEach code can be used once.\n\n' + backupCodes.join('\n') + '\n';
            const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
            const a = document.createElement('a');
            a.href = url;
            a.download = 'elderos-backup-codes.txt';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        });

        $('backup-done-btn').addEventListener('click', () => {
            backupCodes = [];
            $('backup-list').textContent = '';
            render(Object.assign({}, Auth.getUser() || {}, { twoFactorEnabled: true }));
        });

        const cached = Auth.getUser();
        if (cached) render(cached);
        try {
            render(await refresh());
        } catch (ex) {
            if (ex.code !== 'session_expired') Account.show($('tfa-load-error'), ex.message);
        }
    });
})();
