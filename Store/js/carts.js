/*
 * Elderos store — the two carts, saved in localStorage so they survive reloads and logins.
 * Items are paid in Eldercoins (purchase-batch); coin packages are paid by card (Stripe Checkout).
 */
const Carts = (() => {
    'use strict';

    const MAX = 100;
    const listeners = [];

    function clamp(q) {
        return Math.min(MAX, Math.max(1, Math.floor(q)));
    }

    function notify() {
        listeners.forEach((fn) => fn());
    }

    function createCart(key, idField) {
        function validId(v) {
            return typeof v === 'string' ? v.length > 0 : Number.isInteger(v) && v > 0;
        }

        function lines() {
            let raw;
            try {
                raw = JSON.parse(localStorage.getItem(key) || '[]');
            } catch (e) {
                return [];
            }
            if (!Array.isArray(raw)) return [];
            return raw
                .filter((l) => l && typeof l === 'object' && validId(l[idField]) && Number.isFinite(Number(l.quantity)))
                .map((l) => ({ [idField]: l[idField], quantity: clamp(Number(l.quantity)) }));
        }

        function write(next) {
            try {
                localStorage.setItem(key, JSON.stringify(next));
            } catch (e) {
                // storage full or disabled: the cart just isn't saved
            }
            notify();
        }

        const cart = {
            lines,
            quantity(id) {
                const line = lines().find((l) => l[idField] === id);
                return line ? line.quantity : 0;
            },
            add(id, qty) {
                const n = qty === undefined ? 1 : qty;
                const next = lines();
                const line = next.find((l) => l[idField] === id);
                if (line) line.quantity = clamp(line.quantity + n);
                else next.push({ [idField]: id, quantity: clamp(n) });
                write(next);
            },
            set(id, qty) {
                if (!(qty >= 1)) {
                    cart.remove(id);
                    return;
                }
                const next = lines();
                const line = next.find((l) => l[idField] === id);
                if (line) line.quantity = clamp(qty);
                else next.push({ [idField]: id, quantity: clamp(qty) });
                write(next);
            },
            remove(id) {
                write(lines().filter((l) => l[idField] !== id));
            },
            clear() {
                write([]);
            },
            count() {
                return lines().reduce((sum, l) => sum + l.quantity, 0);
            },
            prune(validIds) {
                const all = lines();
                const removed = all.filter((l) => !validIds.has(l[idField])).map((l) => l[idField]);
                if (removed.length) write(all.filter((l) => validIds.has(l[idField])));
                return removed;
            },
        };
        return cart;
    }

    return {
        MAX,
        items: createCart('elderos_store_items', 'productId'),
        coins: createCart('elderos_store_coins', 'packageId'),
        onChange(fn) {
            listeners.push(fn);
        },
        notify,
    };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Carts;
