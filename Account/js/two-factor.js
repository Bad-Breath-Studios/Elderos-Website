/* account.elderos.io/ — the Two-factor row: set up, backup codes, new codes, turn off. */
(function () {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const VIEWS = ['tfa-off', 'tfa-setup', 'tfa-backup', 'tfa-on'];
    let backupCodes = [];
    let current = null;
    let onAccount = () => {};

    function only(id) {
        current = id;
        VIEWS.forEach((v) => { $(v).hidden = v !== id; });
    }

    function setManageOpen(open) {
        $('tfa-manage').hidden = !open;
        $('tfa-manage-btn').setAttribute('aria-expanded', String(open));
        $('tfa-manage-btn').textContent = open ? 'Close' : 'Manage';
    }

    /** From the account: off or on, unless setup or the backup codes are on screen. */
    function render(on) {
        if (current === 'tfa-setup' || current === 'tfa-backup') return;
        const next = on ? 'tfa-on' : 'tfa-off';
        if (next !== current) setManageOpen(false);
        only(next);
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

    async function refresh(fallback) {
        try {
            onAccount(await Account.refreshAccount());
        } catch (ex) {
            onAccount(Object.assign({}, Auth.getUser() || {}, fallback));
        }
    }

    function init(callback) {
        onAccount = callback;

        $('tfa-setup-btn').addEventListener('click', (e) => {
            Account.hide($('tfa-status'));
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

        $('tfa-manage-btn').addEventListener('click', () => {
            Account.hide($('tfa-status'));
            setManageOpen($('tfa-manage').hidden);
        });

        Account.bindForm($('tfa-verify-form'), async (form) => {
            const data = await Account.api('/api/auth/2fa/verify-setup', { auth: true, body: { code: code(form) } });
            showBackupCodes(data.backupCodes);
            // The codes stay on screen; the tile and the cached account catch up underneath.
            await refresh({ twoFactorEnabled: true });
        });

        Account.bindForm($('tfa-regen-form'), async (form) => {
            const data = await Account.api('/api/auth/2fa/backup-codes', { auth: true, body: { code: code(form) } });
            form.reset();
            showBackupCodes(data.backupCodes);
        });

        Account.bindForm($('tfa-disable-form'), async (form) => {
            await Account.api('/api/auth/2fa/disable', { auth: true, body: { code: code(form) } });
            form.reset();
            await refresh({ twoFactorEnabled: false });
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
            current = null;
            render(true);
            Account.show($('tfa-status'), 'Two-factor authentication is on.');
        });
    }

    window.TwoFactor = { init, render };
})();
