/**
 * Elderos — pre-render hide for locked pages
 * Loaded in <head> BEFORE the page renders. Pages normally show at once while navbar.js
 * checks the site status in the background. This hides the document only when the
 * last known status (cookies written by navbar.js, shared by every *.elderos.io site)
 * says this page may be locked:
 *   - the whole site was locked in the last 5 minutes (not the homepage), or
 *   - this page is a staff-only page (elderos_locked_pages; until a first check has
 *     answered, the Hub's default list: store, creators, affiliate, wiki).
 * navbar.js then reveals the page (open, or staff) or redirects without a flash.
 * Keep the cookie names and page keys in step with navbar.js (pageKey()).
 *
 * Safety: auto-reveals after 4 seconds if navbar.js never calls reveal,
 * preventing permanent black screens from script load failures or errors.
 */
(function () {
    var h = location.hostname, p = location.pathname, c = document.cookie;
    var home = (h === 'elderos.io' || h === 'www.elderos.io' || h === 'localhost');

    var key = 'home';
    var subs = ['creators', 'adventurers', 'hiscores', 'vote', 'store', 'play', 'staff', 'news', 'wiki'];
    for (var i = 0; i < subs.length; i++) {
        if (h.indexOf(subs[i]) !== -1) { key = subs[i]; break; }
    }
    if (key === 'home' && p.indexOf('/pages/affiliate') === 0) key = 'affiliate';

    var siteLocked = !home && /(?:^|;\s*)elderos_site_locked=1(?:;|$)/.test(c);
    var m = c.match(/(?:^|;\s*)elderos_locked_pages=([^;]*)/);
    var locked = m ? (m[1] === '-' ? [] : m[1].split('.')) : ['store', 'creators', 'affiliate', 'wiki'];
    var pageLocked = key !== 'home' && key !== 'staff' && locked.indexOf(key) !== -1;

    if (!siteLocked && !pageLocked) return;
    document.documentElement.style.visibility = 'hidden';
    window.__elderosPageHidden = true;
    // Safety net — reveal page if navbar.js fails to do so within 4 seconds
    window.__lockdownRevealTimer = setTimeout(function () {
        window.__elderosPageHidden = false;
        document.documentElement.style.visibility = '';
    }, 4000);
})();
