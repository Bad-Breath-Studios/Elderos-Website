/**
 * Elderos — Site Lockdown Pre-render Hide
 * Loaded in <head> BEFORE page renders. Pages normally show at once while navbar.js
 * checks the lockdown status in the background (a lockdown redirects a moment later).
 * Only when a check in the last 5 minutes found the site locked does this hide the
 * document on non-homepage subdomains, so navbar.js can reveal it after the check
 * passes (staff bypass) or redirect without a flash of content.
 *
 * Safety: auto-reveals after 4 seconds if navbar.js never calls reveal,
 * preventing permanent black screens from script load failures or errors.
 */
(function () {
    var h = location.hostname;
    if (h !== 'elderos.io' && h !== 'www.elderos.io' && h !== 'localhost') {
        // Only a lockdown seen in the last 5 minutes (on any subdomain) hides the page.
        if (!/(?:^|;\s*)elderos_site_locked=1(?:;|$)/.test(document.cookie)) return;
        document.documentElement.style.visibility = 'hidden';
        // Safety net — reveal page if navbar.js fails to do so within 4 seconds
        window.__lockdownRevealTimer = setTimeout(function () {
            document.documentElement.style.visibility = '';
        }, 4000);
    }
})();
