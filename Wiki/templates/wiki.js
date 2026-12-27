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

    function update() {
        var query = input.value.trim().toLowerCase();
        list.textContent = '';
        active = -1;
        if (pages === null) { list.hidden = true; return; }
        shown = query ? matches(query) : [];
        if (!query) { list.hidden = true; return; }
        if (!shown.length) {
            var none = document.createElement('li');
            none.className = 'result-none';
            none.textContent = 'No pages found';
            list.appendChild(none);
        }
        shown.forEach(function (page) {
            var item = document.createElement('li');
            var link = document.createElement('a');
            var title = document.createElement('span');
            var category = document.createElement('span');
            link.href = page.u;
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
    }

    function mark(index) {
        var links = list.querySelectorAll('a');
        if (!links.length) return;
        active = (index + links.length) % links.length;
        links.forEach(function (link, i) { link.classList.toggle('active', i === active); });
    }

    input.addEventListener('focus', load);
    input.addEventListener('input', function () { load(); update(); });
    input.addEventListener('keydown', function (event) {
        if (event.key === 'ArrowDown') { event.preventDefault(); mark(active + 1); }
        else if (event.key === 'ArrowUp') { event.preventDefault(); mark(active < 0 ? -1 : active - 1); }
        else if (event.key === 'Escape') { list.hidden = true; }
        else if (event.key === 'Enter' && shown.length && !list.hidden) {
            window.location.href = shown[active >= 0 ? active : 0].u;
        }
    });
    document.addEventListener('click', function (event) {
        if (!event.target.closest('.wiki-search')) list.hidden = true;
    });
}());
