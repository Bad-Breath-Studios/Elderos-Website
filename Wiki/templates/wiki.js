/* Elderos Wiki: the version tabs over a monster's info box. A page can hold several switchers. */
(function () {
    'use strict';

    document.querySelectorAll('.versions').forEach(function (box, number) {
        var bar = box.querySelector(':scope > .version-tabs');
        if (!bar) return;
        var tabs = Array.prototype.slice.call(bar.querySelectorAll('.version-tab'));
        var panels = Array.prototype.slice.call(box.querySelectorAll(':scope > .version-panel'));

        function select(tab) {
            var version = tab.getAttribute('data-version');
            tabs.forEach(function (other) {
                other.setAttribute('aria-selected', String(other === tab));
                other.tabIndex = other === tab ? 0 : -1;   // Tab reaches the chosen one; arrows move between them
            });
            panels.forEach(function (panel) { panel.hidden = panel.getAttribute('data-version') !== version; });
        }

        box.classList.add('versions-on');   // the tabs work now: show them, and drop each box's own name
        bar.setAttribute('role', 'tablist');
        tabs.forEach(function (tab, index) {
            var id = 'versions-' + number + '-' + index;
            tab.setAttribute('role', 'tab');
            tab.id = id + '-tab';
            panels.forEach(function (panel) {
                if (panel.getAttribute('data-version') !== tab.getAttribute('data-version')) return;
                panel.id = id + '-panel';
                panel.setAttribute('role', 'tabpanel');
                panel.setAttribute('aria-labelledby', tab.id);
                tab.setAttribute('aria-controls', panel.id);
            });
            tab.addEventListener('click', function () { select(tab); });
            tab.addEventListener('keydown', function (event) {
                var step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
                if (!step) return;
                event.preventDefault();
                var next = tabs[(index + step + tabs.length) % tabs.length];
                select(next);
                next.focus();
            });
        });
        if (tabs.length) select(tabs[0]);
    });
}());

/* Elderos Wiki: search suggestions. The list of pages is /search.json, built with the wiki. */
(function () {
    'use strict';

    var input = document.getElementById('wiki-search');
    var list = document.getElementById('wiki-results');
    if (!input || !list) return;

    var pages = null;   // [{t: title, u: address, c: category, s: summary, i: icon of an item, if any}]; null until the fetch resolves
    var withIcons = false;   // whether this wiki was built with pictures
    var loading = false;
    var shown = [];
    var active = -1;

    function load() {
        if (pages !== null || loading) return;
        loading = true;
        fetch('/search.json')
            .then(function (response) { return response.ok ? response.json() : Promise.reject(); })
            .then(function (data) {
                pages = Array.isArray(data) ? data : [];
                withIcons = pages.some(function (page) { return page.i; });
                loading = false;
                update();
            })
            .catch(function () { loading = false; });   // pages stays null, so a later focus retries
    }

    function close() {
        list.hidden = true;
        input.setAttribute('aria-expanded', 'false');
        mark(-1);
    }

    function matches(query) {
        var starts = [], contains = [], inSummary = [];
        pages.forEach(function (page) {
            var title = page.t.toLowerCase();
            if (title.indexOf(query) === 0) starts.push(page);
            else if (title.indexOf(query) > 0) contains.push(page);
            else if ((page.s || '').toLowerCase().indexOf(query) >= 0) inSummary.push(page);
        });
        return starts.concat(contains, inSummary).slice(0, 8);
    }

    /* Show what fits the text typed so far, or close when there is none. Only while the box has the focus: the list of
       pages can arrive after the reader has left it. */
    function update() {
        var query = input.value.trim().toLowerCase();
        close();
        list.textContent = '';
        shown = pages !== null && query ? matches(query) : [];
        if (pages === null || !query || document.activeElement !== input) return;
        if (!shown.length) {
            var none = document.createElement('li');
            none.className = 'result-none';
            none.setAttribute('role', 'option');
            none.setAttribute('aria-disabled', 'true');
            none.textContent = 'No pages found';
            list.appendChild(none);
        }
        shown.forEach(function (page, index) {
            var item = document.createElement('li');
            var link = document.createElement('a');
            var title = document.createElement('span');
            var category = document.createElement('span');
            item.id = 'wiki-result-' + index;
            item.setAttribute('role', 'option');
            item.setAttribute('aria-selected', 'false');
            link.href = page.u;
            link.tabIndex = -1;   // the arrows choose; Tab leaves the search
            if (withIcons) {   // a page without an icon gets an empty place, so all titles line up
                var icon = document.createElement(page.i ? 'img' : 'span');
                icon.className = 'result-icon';
                if (page.i) {
                    icon.alt = '';   // the title follows
                    icon.width = 36;
                    icon.height = 32;
                    icon.loading = 'lazy';
                    icon.src = page.i;
                }
                link.appendChild(icon);
            }
            title.textContent = page.t;
            category.className = 'result-category';
            category.textContent = page.c;
            link.appendChild(title);
            link.appendChild(category);
            item.appendChild(link);
            list.appendChild(item);
        });
        list.hidden = false;
        input.setAttribute('aria-expanded', 'true');
    }

    /* Choose a result; -1 for none. The focus stays in the box, so a screen reader is told which one it is. */
    function mark(index) {
        active = index;
        list.querySelectorAll('a').forEach(function (link, i) {
            link.classList.toggle('active', i === index);
            link.parentNode.setAttribute('aria-selected', String(i === index));
            if (i === index) link.parentNode.scrollIntoView({ block: 'nearest' });
        });
        if (index < 0) input.removeAttribute('aria-activedescendant');
        else input.setAttribute('aria-activedescendant', 'wiki-result-' + index);
    }

    function step(by) {
        if (list.hidden) update();   // closed with Escape: an arrow opens it again
        if (list.hidden || !shown.length) return;
        mark(active < 0 ? (by > 0 ? 0 : shown.length - 1) : (active + by + shown.length) % shown.length);
    }

    input.addEventListener('focus', function () { load(); update(); });
    input.addEventListener('blur', close);
    input.addEventListener('input', function () { load(); update(); });
    input.addEventListener('keydown', function (event) {
        if (event.key === 'ArrowDown') { event.preventDefault(); step(1); }
        else if (event.key === 'ArrowUp') { event.preventDefault(); step(-1); }
        else if (event.key === 'Escape' && !list.hidden) { event.preventDefault(); close(); }   // the text stays; a second Escape clears it
        else if (event.key === 'Enter' && shown.length && !list.hidden) {
            window.location.href = shown[active >= 0 ? active : 0].u;
        }
    });
    // Pressing on the list must not take the focus from the box: that would close it before the click arrives.
    list.addEventListener('mousedown', function (event) { event.preventDefault(); });
}());

/* Elderos Wiki: click a picture to see it large. Escape, the cross or a click anywhere closes it. */
(function () {
    'use strict';

    if (typeof HTMLDialogElement === 'undefined') return;   // very old browser: pictures stay as they are
    var pictures = document.querySelectorAll('.wiki-figure img, .infobox-image img:not(.item-picture)');   // item icons gain nothing
    if (!pictures.length) return;

    var box = document.createElement('dialog');
    box.className = 'wiki-zoom';
    box.setAttribute('aria-label', 'Picture');
    var close = document.createElement('button');
    close.type = 'button';
    close.className = 'wiki-zoom-close';
    close.setAttribute('aria-label', 'Close');
    close.textContent = '\u00d7';
    var large = document.createElement('img');
    large.alt = '';
    var caption = document.createElement('p');
    caption.className = 'wiki-zoom-caption';
    box.appendChild(close);
    box.appendChild(large);
    box.appendChild(caption);
    document.body.appendChild(box);

    function open(picture) {
        var natural = picture.naturalWidth || picture.width;
        var tall = picture.naturalHeight || picture.height;
        if (!natural || !tall) return;
        // As large as the window allows, but never more than three times its real size.
        var scale = Math.min((window.innerWidth * 0.92) / natural, (window.innerHeight * 0.82) / tall, 3);
        large.src = picture.currentSrc || picture.src;
        large.alt = picture.alt;
        large.style.width = Math.round(natural * scale) + 'px';
        large.classList.toggle('wiki-zoom-pixels', scale > 1.5);
        var figure = picture.closest('figure');
        var text = figure && figure.querySelector('figcaption');
        caption.textContent = text ? text.textContent : picture.alt;
        caption.hidden = !caption.textContent;
        box.showModal();
    }

    box.addEventListener('click', function () { box.close(); });

    function enable(picture) {
        picture.classList.add('wiki-zoomable');
        picture.tabIndex = 0;
        picture.setAttribute('role', 'button');
        picture.setAttribute('aria-label', (picture.alt ? picture.alt + ': ' : '') + 'show larger');
        picture.addEventListener('click', function () { open(picture); });
        picture.addEventListener('keydown', function (event) {
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(picture); }
        });
    }

    Array.prototype.forEach.call(pictures, function (picture) {
        if (picture.closest('.wiki-figure')) { enable(picture); return; }
        // In an info box only real pictures, not a skill or rank icon.
        function check() { if (picture.naturalWidth >= 120) enable(picture); }
        if (picture.complete) check();
        else picture.addEventListener('load', check);
    });
}());
