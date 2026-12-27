/* Elderos Wiki: search suggestions. The list of pages is /search.json, built with the wiki. */
(function () {
    'use strict';

    var input = document.getElementById('wiki-search');
    var list = document.getElementById('wiki-results');
    if (!input || !list) return;

    var pages = null;   // [{t: title, u: address, c: category, s: summary}]; null until the fetch resolves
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
