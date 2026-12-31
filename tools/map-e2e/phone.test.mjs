import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PHONE } from '../../Map/js/phone.js';

test('the phone rule in the script is the one in the stylesheet', () => {
    const css = readFileSync(new URL('../../Map/css/map.css', import.meta.url), 'utf8');
    assert.ok(css.includes(`@media ${PHONE} {`));
});
