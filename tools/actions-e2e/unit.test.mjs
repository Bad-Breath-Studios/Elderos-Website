// The buttons' data-on-click="" actions (shared/actions.js). usage: node --test tools/actions-e2e/unit.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');
const Actions = vm.runInNewContext(read('shared/actions.js') + ';Actions', { WeakSet, console });
const plain = (v) => JSON.parse(JSON.stringify(v));

test('reads calls and passes the arguments on', () => {
  const calls = []; const el = {}; const event = {};
  Actions.allow({ A: { b(...args) { calls.push([this.name, args]); }, name: 'A' } });
  Actions.run(`A.b(1, -2, 'it\\'s; (x)', true, null); A.b({ id: 5, search: 'Bob' }, this, event);`, el, event);
  assert.deepEqual(plain(calls[0]), ['A', [1, -2, "it's; (x)", true, null]]);
  assert.deepEqual(plain(calls[1][1][0]), { id: 5, search: 'Bob' });
  assert.ok(calls[1][1][1] === el && calls[1][1][2] === event);
});

test('runs nothing else', () => {
  Actions.allow({ A: { b() {}, name: 'x' } });
  for (const bad of ['alert(1)', 'A.b(alert(1))', 'A.b', 'A.b(1', "A.b('x)", 'A.b(1) A.b(2)', 'A.b(1+1)', 'A.x = 1', 'A.b().c()', 'window.close()', 'A.constructor()', 'A.name()', 'A.__proto__()', 'B.b()']) {
    assert.throws(() => Actions.run(bad, {}, {}), undefined, bad);
  }
});

const pages = { Staff: 'Staff/js/dashboard-init.js', Vote: 'Vote/js/vote.js' };
const sources = (site) => [...readdirSync(new URL(`${site}/js/`, root)).filter((f) => f.endsWith('.js')).map((f) => `${site}/js/${f}`),
  ...readdirSync(new URL(`${site}/`, root)).filter((f) => f.endsWith('.html')).map((f) => `${site}/${f}`)];

test('every action names a function that exists', () => {
  let found = 0;
  for (const [site, init] of Object.entries(pages)) {
    const allowed = /Actions\.allow\(\{([^}]*)\}\)/.exec(read(init))[1].split(',').map((n) => n.trim());
    const code = Object.fromEntries(sources(site).filter((f) => f.endsWith('.js')).map((f) => [f, read(f)]));
    const has = (object, method) => {
      const at = Object.values(code).find((s) => new RegExp(`^const ${object} = \\{`, 'm').test(s));
      return at && new RegExp(`^    (async )?${method}\\(.*\\) \\{`, 'm').test(at);
    };
    for (const file of sources(site)) {
      for (let [, , action] of read(file).matchAll(/data-on-(click|change|error)="([^"]*)"/g)) {
        found++;
        action = action.replace(/\\'/g, "'").replace('${callbackName}', 'ItemSearch.goToItemPage');
        action = action.replace(/'\$\{(?:[^{}]|\{[^{}]*\})*\}'/g, "'x'").replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, '1');
        for (const { root: object, method } of Actions.parse(action)) {
          if (object === 'Actions') { assert.equal(typeof Actions[method], 'function', method); continue; }
          assert.ok(allowed.includes(object), `${file}: ${object} is not allowed in ${init}`);
          assert.ok(has(object, method), `${file}: ${object}.${method}`);
        }
      }
      // names handed to a pagination helper
      for (const [, object, method] of read(file).matchAll(/'(ItemSearch|Players|Search)\.(\w+)'/g)) {
        assert.ok(allowed.includes(object) && has(object, method), `${file}: ${object}.${method}`);
      }
    }
  }
  assert.ok(found > 90, `only ${found} actions found`);
});

test('no page uses inline handlers, which the security rules block', () => {
  for (const site of ['Home', 'Hiscores', 'Play', 'Staff', 'Vote', 'News', 'Adventurers', 'Account', 'Store', 'shared']) {
    const files = readdirSync(new URL(`${site}/`, root), { recursive: true }).map((f) => `${site}/${f.replaceAll('\\', '/')}`);
    for (const file of files.filter((f) => /\.(js|html)$/.test(f) && !f.includes('/lib/'))) {
      const bad = read(file).match(/(?<![\w.-])on(click|change|error|input|load|submit|key\w+|mouse\w+|focus|blur)=\\?["'](?!\\?["'])[^\n]{0,60}/);
      assert.equal(bad, null, `${file}: ${bad?.[0]}`);
    }
  }
});
