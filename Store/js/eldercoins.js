/*
 * Elderos store — Eldercoins tab: package cards (bought by card through Stripe Checkout).
 */
const Eldercoins = (() => {
    'use strict';

    const $ = (id) => document.getElementById(id);

    function packageImage(pkg) {
        const img = Store.el('img', 'package-image');
        img.alt = '';
        img.src = `/assets/eldercoins/package_${Number(pkg.id)}.png`;
        img.addEventListener('error', () => {
            if (!img.src.endsWith('/coins.png')) img.src = '/assets/eldercoins/coins.png';
        }, { once: false });
        return img;
    }

    function applyButton(btn, pkg) {
        const n = Carts.coins.quantity(pkg.id);
        btn.textContent = n > 0 ? `In cart ×${n}` : 'Add to cart';
        btn.dataset.kind = n > 0 ? 'incart' : 'add';
        btn.disabled = n >= Carts.MAX;
    }

    function card(pkg) {
        const el = Store.el('article', pkg.featured ? 'package-card featured' : 'package-card');
        el.dataset.packageId = String(pkg.id);
        const bonus = StoreModel.bonusPercent(pkg);
        if (bonus > 0) el.appendChild(Store.el('span', 'badge badge-bonus package-bonus', `+${bonus}% BONUS`));
        el.appendChild(packageImage(pkg));
        el.appendChild(Store.el('h3', 'package-name', pkg.name || 'Eldercoins'));
        const coins = Store.el('div', 'package-coins');
        coins.appendChild(Store.el('strong', null, StoreModel.formatCoins(StoreModel.packageCoins(pkg))));
        coins.appendChild(Store.el('span', null, 'Eldercoins'));
        el.appendChild(coins);
        if (Number(pkg.bonusTokens) > 0) {
            el.appendChild(Store.el('p', 'package-detail',
                `${StoreModel.formatCoins(pkg.tokens)} + ${StoreModel.formatCoins(pkg.bonusTokens)} bonus`));
        }
        el.appendChild(Store.el('div', 'package-price', StoreModel.formatDollars(pkg.priceCents)));
        const btn = Store.el('button', 'btn btn-coins package-btn');
        btn.type = 'button';
        applyButton(btn, pkg);
        btn.addEventListener('click', () => Carts.coins.add(pkg.id, 1));
        el.appendChild(btn);
        return el;
    }

    function show() {
        const packages = Store.state.packages;
        $('package-grid').replaceChildren(...packages.map(card));
        $('packages-empty').hidden = packages.length > 0;
    }

    function updateButtons() {
        document.querySelectorAll('.package-card').forEach((el) => {
            const pkg = Store.packageById(Number(el.dataset.packageId));
            const btn = el.querySelector('.package-btn');
            if (pkg && btn) applyButton(btn, pkg);
        });
    }

    return { show, updateButtons, packageImage };
})();
