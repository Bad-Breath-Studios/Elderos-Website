/*
 * Account site settings.
 * TURNSTILE_SITE_KEY: leave empty to keep the captcha off. To turn it on, set the Cloudflare
 * Turnstile site key here, set turnstile.enabled/secret_key in the Hub config, and add
 * https://challenges.cloudflare.com to script-src and frame-src in Account/.htaccess.
 */
window.ACCOUNT_CONFIG = {
    TURNSTILE_SITE_KEY: '',
};
