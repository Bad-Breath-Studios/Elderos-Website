/*
 * Elderos store — Featured tab: banner carousel, "New & featured", side Featured and Top sellers.
 */
const Featured = (() => {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let timer = null;
    let index = 0;
    let paused = false;

    function ctaTarget(action) {
        const a = String(action || '');
        if (a === 'eldercoins') return 'eldercoins';
        if (a.startsWith('category:')) {
            const slug = a.slice('category:'.length);
            if (Store.state.tabs.includes(slug)) return slug;
        }
        return 'featured';
    }

    function slide(b) {
        const s = Store.el('div', 'slide');
        if (typeof b.imageUrl === 'string' && b.imageUrl) {
            const img = Store.el('img', 'slide-image');
            img.alt = '';
            img.src = b.imageUrl;
            img.addEventListener('error', () => { img.hidden = true; });
            s.appendChild(img);
        }
        const body = Store.el('div', 'slide-body');
        if (Number(b.discountPercent) > 0) {
            const off = Store.el('div', 'slide-off');
            off.appendChild(Store.el('strong', null, `${Number(b.discountPercent)}%`));
            off.appendChild(Store.el('span', null, 'OFF'));
            body.appendChild(off);
        }
        body.appendChild(Store.el('h2', 'slide-title', b.title || ''));
        if (b.description) body.appendChild(Store.el('p', 'slide-text', b.description));
        if (b.ctaText) {
            const cta = Store.el('button', 'btn slide-cta', b.ctaText);
            cta.type = 'button';
            cta.addEventListener('click', () => Store.go(ctaTarget(b.ctaAction)));
            body.appendChild(cta);
        }
        s.appendChild(body);
        return s;
    }

    function goTo(i) {
        const slides = $('carousel-track').children;
        if (!slides.length) return;
        index = (i + slides.length) % slides.length;
        Array.from(slides).forEach((s, n) => s.classList.toggle('active', n === index));
        Array.from($('carousel-dots').children).forEach((d, n) => {
            d.classList.toggle('active', n === index);
            d.setAttribute('aria-current', n === index ? 'true' : 'false');
        });
    }

    function startTimer() {
        stopTimer();
        if (reduceMotion || $('carousel-track').children.length < 2) return;
        timer = setInterval(() => { if (!paused) goTo(index + 1); }, (window.STORE_CONFIG && window.STORE_CONFIG.CAROUSEL_MS) || 6000);
    }

    function stopTimer() {
        if (timer) clearInterval(timer);
        timer = null;
    }

    function renderCarousel() {
        const banners = Store.state.banners.filter((b) => b && (b.title || b.imageUrl));
        $('carousel').hidden = banners.length === 0;
        $('carousel-track').replaceChildren(...banners.map(slide));
        $('carousel-dots').replaceChildren(...banners.map((b, n) => {
            const d = Store.el('button', 'dot');
            d.type = 'button';
            d.setAttribute('aria-label', `Banner ${n + 1}`);
            d.addEventListener('click', () => { goTo(n); startTimer(); });
            return d;
        }));
        $('carousel-dots').hidden = banners.length < 2;
        index = 0;
        goTo(0);
        startTimer();
    }

    function show() {
        renderCarousel();
        const featured = StoreModel.featured(Store.state.products);
        $('featured-row').replaceChildren(...featured.slice(0, 8).map(Products.card));
        $('side-featured').replaceChildren(...featured.slice(0, 3).map(Products.mini));
        const top = StoreModel.topSellers(Store.state.products, 5);
        $('top-sellers').replaceChildren(...top.map((p, n) => {
            const li = Store.el('li', `top-seller rank-${n + 1}`);
            li.appendChild(Store.el('span', 'top-rank', String(n + 1)));
            li.appendChild(Products.mini(p));
            li.appendChild(Store.el('span', 'top-sold', `${StoreModel.formatCoins(p.salesCount)} sold`));
            return li;
        }));
        $('top-sellers-empty').hidden = top.length > 0;
    }

    function hide() {
        stopTimer();
    }

    function init() {
        const carousel = $('carousel');
        carousel.addEventListener('mouseenter', () => { paused = true; });
        carousel.addEventListener('mouseleave', () => { paused = false; });
        carousel.addEventListener('focusin', () => { paused = true; });
        carousel.addEventListener('focusout', () => { paused = false; });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    return { show, hide };
})();
