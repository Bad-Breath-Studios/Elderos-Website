/**
 * Elderos — Site Lockdown Pre-render Hide
 * Loaded in <head> BEFORE page renders. Hides the document on non-homepage
 * subdomains so navbar.js can check lockdown status without a flash of content.
 * navbar.js will reveal the page after the check passes, or redirect if locked.
 *
 * Safety: auto-reveals after 4 seconds if navbar.js never calls reveal,
 * preventing permanent black screens from script load failures or errors.
 */
(function () {
    var h = location.hostname;
    if (h !== 'elderos.io' && h !== 'www.elderos.io' && h !== 'localhost') {
        // A check in the last 5 minutes (on any subdomain) found the site open: show the
        // page straight away. navbar.js re-checks in the background and still redirects
        // if a lockdown has started since.
        if (/(?:^|;\s*)elderos_site_open=1(?:;|$)/.test(document.cookie)) return;
        document.documentElement.style.visibility = 'hidden';
        // Safety net — reveal page if navbar.js fails to do so within 4 seconds
        window.__lockdownRevealTimer = setTimeout(function () {
            document.documentElement.style.visibility = '';
        }, 4000);
    }
})();
