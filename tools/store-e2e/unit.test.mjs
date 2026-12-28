// Unit tests for Store/js/store-model.js and Store/js/carts.js.
// run: node --test tools/store-e2e/unit.test.mjs   (from the Elderos-Website root)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
const M = require('../../Store/js/store-model.js');
const Carts = require('../../Store/js/carts.js');

const P = (o) => ({ id: 'x', name: 'X', category: 'cosmetics', priceTokens: 1000, worlds: ['all'], ...o });

test('sale price matches the Hub (ceil)', () => {
  assert.equal(M.salePrice(P({ priceTokens: 2000, discountPercent: 20 })), 1600);
  assert.equal(M.salePrice(P({ priceTokens: 1200, discountPercent: 15 })), 1020);
  assert.equal(M.salePrice(P({ priceTokens: 999, discountPercent: 33 })), Math.ceil(999 * 67 / 100));
  assert.equal(M.salePrice(P({ priceTokens: undefined, price: 800 })), 800);
  assert.equal(M.salePrice(P({ discountPercent: 0 })), 1000);
});

test('limited products and categories', () => {
  const products = [P({ id: 'a', category: 'mystery-boxes' }), P({ id: 'b', category: 'cosmetics' }),
    P({ id: 'c', category: 'cosmetics', limited: { totalStock: 50 } }), P({ id: 'd', category: 'events', limited: { totalStock: 5 } })];
  assert.equal(M.isLimited(products[2]), true);
  assert.equal(M.isLimited(P({ limited: { totalStock: 0 } })), false);
  assert.deepEqual(M.categories(products), ['mystery-boxes', 'cosmetics']);
  assert.equal(M.categoryLabel('mystery-boxes'), 'Mystery Boxes');
  assert.equal(M.categoryLabel('pet-skins'), 'Pet Skins');
});

test('filter by category, search, world and sort', () => {
  const products = [
    P({ id: 'cape', name: 'Fire Cape', category: 'untradeables', priceTokens: 1500, worlds: ['economy', 'pvp'], salesCount: 1 }),
    P({ id: 'def', name: 'Dragon Defender', category: 'untradeables', priceTokens: 800, worlds: ['pvp'], salesCount: 9 }),
    P({ id: 'torso', name: 'Fighter Torso', description: 'Strength bonus', category: 'untradeables', priceTokens: 1200, discountPercent: 15, worlds: ['economy'] }),
    P({ id: 'hat', name: 'Party hat', category: 'cosmetics' }),
    P({ id: 'lim', name: 'Limited cape', category: 'untradeables', limited: { totalStock: 3 } }),
  ];
  const ids = (list) => list.map((p) => p.id);
  assert.deepEqual(ids(M.filterProducts(products, { category: 'untradeables' })), ['cape', 'def', 'torso']);
  assert.deepEqual(ids(M.filterProducts(products, { category: 'untradeables', world: 'economy' })), ['cape', 'torso']);
  assert.deepEqual(ids(M.filterProducts(products, { category: 'untradeables', search: 'strength' })), ['torso']);
  assert.deepEqual(ids(M.filterProducts(products, { category: 'untradeables', sort: 'price-asc' })), ['def', 'torso', 'cape']);
  assert.deepEqual(ids(M.filterProducts(products, { category: 'untradeables', sort: 'price-desc' })), ['cape', 'torso', 'def']);
  assert.deepEqual(ids(M.filterProducts(products, { category: 'untradeables', sort: 'best' })), ['def', 'cape', 'torso']);
  assert.deepEqual(ids(M.filterProducts(products, { category: 'cosmetics', world: 'league' })), ['hat']);
});

test('featured and top sellers skip limited items', () => {
  const products = [P({ id: 'a', featured: true, salesCount: 2 }), P({ id: 'b', featured: true, limited: { totalStock: 1 }, salesCount: 50 }),
    P({ id: 'c', salesCount: 7 }), P({ id: 'd', salesCount: 0 })];
  assert.deepEqual(M.featured(products).map((p) => p.id), ['a']);
  assert.deepEqual(M.topSellers(products).map((p) => p.id), ['c', 'a']);
});

test('packages', () => {
  assert.equal(M.bonusPercent({ tokens: 5000, bonusTokens: 500 }), 10);
  assert.equal(M.bonusPercent({ tokens: 1000, bonusTokens: 0 }), 0);
  assert.equal(M.packageCoins({ tokens: 5000, bonusTokens: 500 }), 5500);
  assert.equal(M.formatDollars(4500), '$45.00');
  assert.equal(M.formatCoins(1234567), '1,234,567');
});

test('event window and countdown', () => {
  const now = Date.parse('2026-12-18T12:00:00Z');
  assert.equal(M.isEventActive({ startTime: '2026-12-01T00:00:00Z', endTime: '2026-12-31T00:00:00Z' }, now), true);
  assert.equal(M.isEventActive({ startTime: '2026-01-01T00:00:00Z', endTime: '2026-03-28T23:59:59Z' }, now), false);
  assert.equal(M.isEventActive({ startTime: now + 1000, endTime: now + 5000 }, now), false);
  assert.equal(M.isEventActive(null, now), false);
  assert.deepEqual(M.countdownParts(((2 * 24 + 3) * 3600 + 4 * 60 + 5) * 1000), { days: 2, hours: 3, minutes: 4, seconds: 5 });
  assert.deepEqual(M.countdownParts(-5), { days: 0, hours: 0, minutes: 0, seconds: 0 });
  assert.equal(M.pad2(7), '07');
});

test('stock levels, tabs and colours', () => {
  assert.equal(M.stockLevel(40, 50), 'high');
  assert.equal(M.stockLevel(10, 50), 'mid');
  assert.equal(M.stockLevel(5, 50), 'low');
  assert.equal(M.stockLevel(0, 0), 'none');
  assert.equal(M.parseTab('#cosmetics', ['featured', 'cosmetics']), 'cosmetics');
  assert.equal(M.parseTab('#nope', ['featured', 'cosmetics']), 'featured');
  assert.equal(M.parseTab('', ['featured']), 'featured');
  assert.equal(M.safeColor('#8B5CF6', '#fff'), '#8B5CF6');
  assert.equal(M.safeColor('red;background:url(x)', '#fff'), '#fff');
});

test('carts: add, merge, cap, set, remove, count, persistence', () => {
  store.clear();
  Carts.items.add('fire-cape');
  Carts.items.add('fire-cape', 2);
  Carts.items.add('full-void', 500);
  assert.deepEqual(Carts.items.lines(), [{ productId: 'fire-cape', quantity: 3 }, { productId: 'full-void', quantity: 100 }]);
  assert.equal(Carts.items.count(), 103);
  Carts.items.set('fire-cape', 0);
  assert.equal(Carts.items.quantity('fire-cape'), 0);
  assert.equal(JSON.parse(store.get('elderos_store_items')).length, 1);
  Carts.coins.add(2, 2);
  assert.deepEqual(Carts.coins.lines(), [{ packageId: 2, quantity: 2 }]);
  Carts.items.clear();
  assert.equal(Carts.items.count(), 0);
});

test('carts: prune drops products no longer sold and reports them', () => {
  store.clear();
  Carts.items.add('a'); Carts.items.add('gone'); Carts.items.add('b');
  assert.deepEqual(Carts.items.prune(new Set(['a', 'b'])), ['gone']);
  assert.deepEqual(Carts.items.lines().map((l) => l.productId), ['a', 'b']);
});

test('carts: corrupt storage is ignored, not thrown', () => {
  store.set('elderos_store_items', '{not json');
  assert.deepEqual(Carts.items.lines(), []);
  store.set('elderos_store_items', JSON.stringify([{ productId: 'ok', quantity: 2 }, { productId: {}, quantity: 1 }, { productId: 'neg', quantity: -4 }, 'junk']));
  assert.deepEqual(Carts.items.lines(), [{ productId: 'ok', quantity: 2 }, { productId: 'neg', quantity: 1 }]);
});

test('carts: listeners fire on change', () => {
  store.clear();
  let n = 0;
  Carts.onChange(() => { n += 1; });
  Carts.coins.add(1);
  Carts.coins.remove(1);
  assert.equal(n, 2);
});

test('carts: subtract removes only what was bought and keeps lines added since', () => {
  store.clear();
  Carts.coins.add(1, 2); Carts.coins.add(2, 1); Carts.coins.add(3, 4);
  Carts.coins.subtract([{ packageId: 1, quantity: 2 }, { packageId: 3, quantity: 1 }, { packageId: 9, quantity: 5 }]);
  assert.deepEqual(Carts.coins.lines(), [{ packageId: 2, quantity: 1 }, { packageId: 3, quantity: 3 }]);
  Carts.coins.subtract([{ packageId: 3, quantity: 50 }, null, { packageId: 2, quantity: 'x' }]);
  assert.deepEqual(Carts.coins.lines(), [{ packageId: 2, quantity: 1 }]);
});

test('carts: pending checkout record is read once; none means leave the cart alone', () => {
  store.clear();
  assert.equal(Carts.pending.take(), null);
  Carts.pending.save([{ packageId: 2, quantity: 1 }]);
  assert.deepEqual(Carts.pending.take(), [{ packageId: 2, quantity: 1 }]);
  assert.equal(Carts.pending.take(), null);
  store.set('elderos_store_pending_checkout', '{bad');
  assert.equal(Carts.pending.take(), null);
});

test('cart opens on the Eldercoins tab on the Eldercoins page or when only coins are in it', () => {
  assert.equal(M.defaultCartTab('eldercoins', 3, 0), 'coins');
  assert.equal(M.defaultCartTab('featured', 0, 2), 'coins');
  assert.equal(M.defaultCartTab('featured', 1, 2), 'items');
  assert.equal(M.defaultCartTab('cosmetics', 0, 0), 'items');
  assert.equal(M.defaultCartTab(null, 0, 0), 'items');
});

test('the buyer named at the paying step is the account of the session, not an older cached one', () => {
  assert.equal(M.buyerName('Alice', 'Alice'), 'Alice');
  assert.equal(M.buyerName('Alice', 'alice'), 'Alice');
  assert.equal(M.buyerName('Alice', 'Bob'), 'Bob');
  assert.equal(M.buyerName(null, 'Bob'), 'Bob');
  assert.equal(M.buyerName('Alice', undefined), 'Alice');
  assert.equal(M.buyerName(null, null), null);
});
