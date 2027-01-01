/**
 * Buttons without onclick="". The sites' security rules (script-src 'self') block inline handlers, so write
 *   <button data-on-click="Popup.switchTab('logs')">     also data-on-change and data-on-error
 * and name the objects a page may call once: Actions.allow({ Popup, PlayerView }).
 * An action is one or more calls, split by ";". Arguments: text, numbers, true, false, null, this, event and
 * { key: value }. Nothing else runs: this reads the text, it never evaluates it. Listeners sit on the element
 * itself, so this, event and stopPropagation() work as they did inline.
 */
const Actions = {
    _roots: {},
    _types: ['click', 'change', 'error'],

    allow(roots) { Object.assign(this._roots, roots); },

    // For pictures that fail to load
    hide(el) { el.style.display = 'none'; },
    showNext(el) { el.style.display = 'none'; el.nextElementSibling.style.display = 'flex'; },

    /** "A.b(1, 'x')" -> [{ root: 'A', method: 'b', args: [...] }]. Throws on anything it does not know. */
    parse(text) {
        const tokens = text.match(/'(?:[^'\\]|\\.)*'|-?\d+(?:\.\d+)?|[A-Za-z_$][\w$]*|\S/g) || [];
        let at = 0;
        const fail = () => { throw new Error('Cannot read action: ' + text); };
        const take = (want) => { if (tokens[at++] !== want) fail(); };
        const name = () => { const t = tokens[at++]; if (!/^[A-Za-z_$][\w$]*$/.test(t || '')) fail(); return t; };
        const words = { true: true, false: false, null: null };
        const value = () => {
            const t = tokens[at++];
            if (t === undefined) fail();
            if (t === '{') {
                const fields = [];
                while (tokens[at] !== '}') {
                    const key = name();
                    take(':');
                    fields.push([key, value()]);
                    if (tokens[at] === ',') at++; else if (tokens[at] !== '}') fail();
                }
                at++;
                return { fields };
            }
            if (t[0] === "'" && t.length > 1) return { is: t.slice(1, -1).replace(/\\(.)/g, '$1') };
            if (/^-?\d/.test(t)) return { is: Number(t) };
            if (Object.prototype.hasOwnProperty.call(words, t)) return { is: words[t] };
            if (t === 'this' || t === 'event') return { from: t };
            return fail();
        };
        const calls = [];
        while (at < tokens.length) {
            const root = name();
            take('.');
            const method = name();
            take('(');
            const args = [];
            while (tokens[at] !== ')') {
                args.push(value());
                if (tokens[at] === ',') at++; else if (tokens[at] !== ')') fail();
            }
            at++;
            calls.push({ root, method, args });
            if (at < tokens.length) take(';');
        }
        return calls;
    },

    run(text, el, event) {
        const real = (arg) => {
            if (arg.fields) return Object.fromEntries(arg.fields.map(([key, v]) => [key, real(v)]));
            if (arg.from) return arg.from === 'this' ? el : event;
            return arg.is;
        };
        for (const { root, method, args } of this.parse(text)) {
            const target = Object.prototype.hasOwnProperty.call(this._roots, root) ? this._roots[root] : null;
            if (!target || !Object.prototype.hasOwnProperty.call(target, method) || typeof target[method] !== 'function') {
                throw new Error('Unknown action: ' + root + '.' + method);
            }
            target[method](...args.map(real));
        }
    },

    _bound: new WeakSet(),

    _bind(el) {
        if (this._bound.has(el)) return;
        for (const type of this._types) {
            if (!el.hasAttribute('data-on-' + type)) continue;
            this._bound.add(el);
            const act = (event) => this.run(el.getAttribute('data-on-' + type), el, event);
            el.addEventListener(type, act);
            // a picture that failed before this script ran sends no second error
            if (type === 'error' && el.complete && el.getAttribute('src') && !el.naturalWidth) act(null);
        }
    },

    _scan(node) {
        if (node.nodeType !== 1) return;
        const marked = this._types.map((type) => `[data-on-${type}]`).join();
        if (node.matches(marked)) this._bind(node);
        node.querySelectorAll(marked).forEach((el) => this._bind(el));
    },

    start() {
        this.allow({ Actions: this });
        this._scan(document.documentElement);
        // Runs right after the script that added the element, so before anyone can click it
        new MutationObserver((changes) => changes.forEach((c) => c.addedNodes.forEach((n) => this._scan(n))))
            .observe(document.documentElement, { childList: true, subtree: true });
    },
};

if (typeof document !== 'undefined') Actions.start();
