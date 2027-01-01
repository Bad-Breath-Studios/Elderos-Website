// Unit tests for Adventurers/js/profile-model.js.
// run: node --test tools/adventurers-e2e/unit.test.mjs   (from the Elderos-Website root)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const M = require('../../Adventurers/js/profile-model.js');
const root = fileURLToPath(new URL('../../', import.meta.url));

const SKILLS = [
  { key: 'mining', name: 'Mining', icon: '/shared/sprites/skills/mining.png' },
  { key: 'slayer', name: 'Slayer', icon: '/shared/sprites/skills/slayer.png' },
];

const DATA = () => ({
  totalPlaytimeMinutes: 1570,
  worlds: {
    eco: {
      totalLevel: 1500,
      combatLevel: 99,
      skills: { mining: { level: 85, xp: 3300000, rank: 12 } },
      bossKills: [{ key: 'vorkath', name: 'Vorkath', kills: 12, bestTicks: 210 }],
      pvp: { rating: 1040, best: 1100, fights: 9, wins: 5, titles: 0, tier: 'Silver', ranked: true },
      summary: {
        slayer: { tasks: 41 },
        clues: [{ tier: 'Beginner', done: 2 }, { tier: 'Easy', done: 14 }],
        renown: { points: 6 },
        achievements: { points: 140 },
        collection: { got: 18, total: 140 },
        castle: { rating: 1120 },
      },
    },
  },
});

const CATALOGUE = {
  ranks: ['NONE', 'SAPPHIRE', 'EMERALD', 'RUBY', 'DIAMOND', 'DRAGONSTONE', 'ONYX', 'ZENYTE', 'ETERNAL', 'ASCENDANT'],
  showcaseSlots: { NONE: 3, SAPPHIRE: 4, DRAGONSTONE: 6, ASCENDANT: 8 },
};

test('tabs and parseTab', () => {
  assert.deepEqual(M.TABS, ['overview', 'skills', 'combat', 'progress', 'market', 'casino']);
  assert.equal(M.parseTab('#combat'), 'combat');
  assert.equal(M.parseTab('casino'), 'casino');
  for (const bad of ['#x', '', '#', undefined, null]) assert.equal(M.parseTab(bad), 'overview');
});

test('ticksToTime', () => {
  assert.equal(M.ticksToTime(210), '2:06.0');
  assert.equal(M.ticksToTime(1), '0:00.6');
  assert.equal(M.ticksToTime(99), '0:59.4');
  assert.equal(M.ticksToTime(100), '1:00.0');
  for (const none of [null, undefined, 0, -5, NaN]) assert.equal(M.ticksToTime(none), '—');
});

test('bossIcon maps Hub keys to the sprite files', () => {
  assert.equal(M.bossIcon('vorkath'), '/shared/sprites/bosses/vorkath.png');
  assert.equal(M.bossIcon('general_graardor'), '/shared/sprites/bosses/general_graador.png');
  assert.equal(M.bossIcon('kreearra'), '/shared/sprites/bosses/kree_arra.png');
  assert.equal(M.bossIcon('kril_tsutsaroth'), '/shared/sprites/bosses/kril_tsutsaroth.png');
  assert.equal(M.bossIcon('tztokjad'), '/shared/sprites/bosses/jad.png');
  assert.equal(M.bossIcon('yama'), '/shared/sprites/bosses/yama.png');
  for (const bad of ['araxxor', 'constructor', '../x', '', null]) assert.equal(M.bossIcon(bad), null);
});

test('bossIcon covers every sprite file, and every path exists', () => {
  const keys = ['callisto', 'cerberus', 'chaos_elemental', 'commander_zilyana', 'corporeal_beast',
    'general_graardor', 'giant_mole', 'tztokjad', 'kalphite_queen', 'king_black_dragon', 'kraken', 'kreearra',
    'kril_tsutsaroth', 'nex', 'nightmare', 'scorpia', 'vorkath', 'zulrah',
    'the_hueycoatl', 'venenatis', 'vetion', 'chaos_fanatic', 'crazy_archaeologist', 'dagannoth_rex', 'dagannoth_prime',
    'dagannoth_supreme', 'phantom_muspah', 'duke_sucellus', 'the_leviathan', 'vardorvis', 'the_whisperer', 'yama',
    'doom_of_mokhaiotl'];
  const paths = keys.map(M.bossIcon);
  for (const p of paths) assert.ok(existsSync(root + p.slice(1)), p);
  assert.equal(new Set(paths).size, readdirSync(root + 'shared/sprites/bosses').length);
});

test('presetClass', () => {
  assert.equal(M.presetClass('frame_gold'), 'ps-frame-gold');
  assert.equal(M.presetClass('name_sunset'), 'ps-name-sunset');
  for (const bad of [null, undefined, '', 'a b', 'x"y', 5]) assert.equal(M.presetClass(bad), null);
});

const PRESETS = JSON.parse(readFileSync(new URL('./fixtures/presets.json', import.meta.url), 'utf8'));

test('presets fixture: the catalogue, and presets.css dresses every one of them', () => {
  const css = readFileSync(root + 'Adventurers/css/presets.css', 'utf8');
  assert.equal(PRESETS.presets.length, 59);
  for (const p of PRESETS.presets) {
    assert.ok(new RegExp(`:is\\(#profile-root, \\.ps-demo\\)\\.${M.presetClass(p.id)}[ .:{,)]`).test(css), p.id);
  }
});

test('staff presets: the role opens them, no donator rank does, and only staff are offered them', () => {
  const find = (id) => PRESETS.presets.find((p) => p.id === id);
  const staff = PRESETS.presets.filter(M.staffOnly);
  assert.equal(staff.length, 17);
  assert.deepEqual([...new Set(staff.map((p) => p.staff))], ['ADMINISTRATOR', 'DEVELOPER', 'CO_OWNER', 'OWNER']);
  assert.ok(staff.every((p) => p.rank === undefined));

  const regent = find('frame_regent');
  assert.equal(M.unlocked(regent, 'ASCENDANT', PRESETS), false);
  assert.equal(M.unlocked(regent, 'ASCENDANT', PRESETS, null), false);
  assert.equal(M.unlocked(regent, 'ASCENDANT', PRESETS, 'DEVELOPER'), false);
  assert.equal(M.unlocked(regent, null, PRESETS, 'CO_OWNER'), true);
  assert.equal(M.unlocked(regent, null, PRESETS, 'owner'), true);
  assert.equal(M.unlocked(regent, null, PRESETS, 'YOUTUBER'), false);
  assert.equal(M.unlocked(find('theme_warden'), null, PRESETS, 'MANAGER'), true);
  assert.equal(M.unlocked(find('theme_architect'), null, PRESETS, 'MANAGER'), false);
  // A catalogue from before the staff ladder opens none of them
  assert.equal(M.unlocked(regent, null, { ...PRESETS, staffRanks: undefined }, 'OWNER'), false);
  // Staff get no donator looks for free
  assert.equal(M.unlocked(find('frame_crown'), null, PRESETS, 'OWNER'), false);

  const offered = (role) => PRESETS.presets.filter((p) => M.offered(p, role, PRESETS)).length;
  assert.equal(offered(null), 42);
  assert.equal(offered('MODERATOR'), 42);
  assert.equal(offered('ADMINISTRATOR'), 45);
  assert.equal(offered('DEVELOPER'), 49);
  assert.equal(offered('CO_OWNER'), 54);
  assert.equal(offered('OWNER'), 59);
});

test('editorDraft keeps a staff look for its staff and drops it for anyone else', () => {
  const style = { theme: 'theme_sovereign', frame: null, banner: null, pattern: null, nameStyle: null, effect: null, showcase: [] };
  assert.equal(M.editorDraft({ style, donatorRank: null, staffRole: 'OWNER', showcaseSlots: 3 }, PRESETS).theme, 'theme_sovereign');
  const lost = M.editorDraft({ style, donatorRank: 'ASCENDANT', staffRole: null, showcaseSlots: 8 }, PRESETS);
  assert.equal(lost.theme, null);
  assert.deepEqual(lost.removed, ['Sovereign']);
});

test('bannerUrl only accepts files of the banner folder', () => {
  for (const ok of ['/assets/banners/dark_wood.jpg', '/assets/banners/a1.webp', '/assets/banners/x.png']) {
    assert.equal(M.bannerUrl(ok), ok);
  }
  for (const bad of ['/assets/banners/../x.jpg', '/assets/banners/a.svg', '/assets/banners/A.jpg', 'x.jpg',
    'https://evil.example/assets/banners/a.jpg', '//evil.example/a.jpg', '/assets/banners/a.jpg?x', '/assets/banners/a.jpg\n',
    '/assets/banners/a");x.jpg', '', null, 5]) assert.equal(M.bannerUrl(bad), null, String(bad));
});

test('styleClasses: one class per chosen preset', () => {
  assert.deepEqual(M.styleClasses({ theme: 'theme_ruby', frame: 'frame_gold', nameStyle: 'name_royal',
    pattern: 'pattern_stars', effect: 'effect_snow', banner: null, showcase: ['totalLevel'] }, PRESETS),
  ['ps-frame-gold', 'ps-theme-ruby', 'ps-pattern-stars', 'ps-name-royal', 'ps-effect-snow']);
});

test('styleClasses ignores unknown, misplaced and malformed choices', () => {
  assert.deepEqual(M.styleClasses({ theme: 'theme_gone', frame: 'theme_ruby', effect: 5, pattern: 'constructor' }, PRESETS), []);
  assert.deepEqual(M.styleClasses(null, PRESETS), []);
  assert.deepEqual(M.styleClasses(undefined, PRESETS), []);
  for (const none of [null, undefined, {}, { presets: null }, { presets: [null, {}] }]) {
    assert.deepEqual(M.styleClasses({ theme: 'theme_ruby' }, none), []);
  }
});

test('chosenPreset: a banner needs a usable image', () => {
  const good = { id: 'banner_wood', kind: 'banner', image: '/assets/banners/wood.jpg' };
  const bad = { id: 'banner_bad', kind: 'banner', image: 'https://evil.example/a.jpg' };
  const catalogue = { presets: [good, bad] };
  assert.equal(M.chosenPreset({ banner: 'banner_wood' }, 'banner', catalogue), good);
  assert.equal(M.chosenPreset({ banner: 'banner_bad' }, 'banner', catalogue), null);
  assert.deepEqual(M.styleClasses({ banner: 'banner_wood' }, catalogue), ['ps-banner-wood']);
});

test('safeColour', () => {
  for (const ok of ['#abc', '#abcd', '#e8a03a', '#E8A03A80']) assert.equal(M.safeColour(ok, 'f'), ok);
  for (const bad of ['red', '#ab', '#abcde', '#abcdefa', '#abcdefabc', '#ggg', '#fff;x', null, 12]) {
    assert.equal(M.safeColour(bad, '#000'), '#000');
  }
});

test('slotsFor takes the highest entry at or below the rank', () => {
  assert.equal(M.slotsFor('NONE', CATALOGUE), 3);
  assert.equal(M.slotsFor('RUBY', CATALOGUE), 4);
  assert.equal(M.slotsFor('DRAGONSTONE', CATALOGUE), 6);
  assert.equal(M.slotsFor('ASCENDANT', CATALOGUE), 8);
  assert.equal(M.slotsFor(null, CATALOGUE), 3);
  assert.equal(M.slotsFor('BOGUS', CATALOGUE), 3);
  assert.equal(M.slotsFor('RUBY', null), 3);
});

test('unlocked', () => {
  const ruby = { rank: 'RUBY' };
  assert.equal(M.unlocked(ruby, 'EMERALD', CATALOGUE), false);
  assert.equal(M.unlocked(ruby, 'RUBY', CATALOGUE), true);
  assert.equal(M.unlocked(ruby, 'ASCENDANT', CATALOGUE), true);
  assert.equal(M.unlocked(ruby, null, CATALOGUE), false);
  assert.equal(M.unlocked({ rank: 'NONE' }, null, CATALOGUE), true);
  assert.equal(M.unlocked({ rank: 'BOGUS' }, 'ASCENDANT', CATALOGUE), false);
  assert.equal(M.unlocked(null, 'ASCENDANT', CATALOGUE), false);
  assert.equal(M.unlocked(ruby, 'ASCENDANT', null), false);
});

test('showcase: every fixed key', () => {
  const want = {
    totalLevel: ['Total Level', M.formatNumber(1500)],
    combatLevel: ['Combat Level', '99'],
    renownPoints: ['Renown Points', '6'],
    pvpRating: ['PvP Rating', M.formatNumber(1040)],
    achievementPoints: ['Achievement Points', '140'],
    clueTotal: ['Clues Completed', '16'],
    slayerTasks: ['Slayer Tasks', '41'],
    collectionTotal: ['Collection Log', '18'],
    castleRating: ['Castle Royale', M.formatNumber(1120)],
    playtime: ['Playtime', '1d 2h'],
  };
  const icons = new Set();
  for (const [key, [label, value]] of Object.entries(want)) {
    const got = M.showcase(key, DATA(), SKILLS);
    assert.equal(got.label, label, key);
    assert.equal(got.value, value, key);
    // /assets/ is the site's own folder, /shared/ is copied into every site
    assert.ok(existsSync(root + got.icon.replace(/^\/assets\//, 'Adventurers/assets/').replace(/^\//, '')), key);
    icons.add(got.icon);
  }
  assert.equal(icons.size, 10, 'every key has its own icon');
});

test('showcaseKeys keeps to the slots of the profile', () => {
  const showcase = ['totalLevel', 'combatLevel', 'playtime', 'pvpRating', 'clueTotal'];
  assert.deepEqual(M.showcaseKeys({ style: { showcase }, showcaseSlots: 4 }), showcase.slice(0, 4));
  assert.deepEqual(M.showcaseKeys({ style: { showcase }, showcaseSlots: 8 }), showcase);
  assert.deepEqual(M.showcaseKeys({ style: { showcase } }), showcase.slice(0, 3));
  assert.deepEqual(M.showcaseKeys({ style: { showcase }, showcaseSlots: null }), showcase.slice(0, 3));
  for (const none of [null, {}, { style: null }, { style: {} }, { style: { showcase: 'totalLevel' } }]) {
    assert.deepEqual(M.showcaseKeys(none), []);
  }
});

test('showcase: skill and boss keys', () => {
  assert.deepEqual(M.showcase('skill:mining', DATA(), SKILLS),
    { label: 'Mining', value: '85', icon: '/shared/sprites/skills/mining.png' });
  assert.deepEqual(M.showcase('boss:vorkath', DATA(), SKILLS),
    { label: 'Vorkath', value: '12', icon: '/shared/sprites/bosses/vorkath.png' });
});

test('showcase: a real zero is shown', () => {
  const data = DATA();
  data.worlds.eco.summary.slayer.tasks = 0;
  data.worlds.eco.summary.clues = [{ tier: 'Easy', done: 0 }];
  assert.equal(M.showcase('slayerTasks', data, SKILLS).value, '0');
  assert.equal(M.showcase('clueTotal', data, SKILLS).value, '0');
});

test('showcase: missing data or unknown key is null', () => {
  const bare = { worlds: { eco: { skills: {}, bossKills: null, pvp: null, summary: null } } };
  const keys = ['totalLevel', 'combatLevel', 'renownPoints', 'pvpRating', 'achievementPoints', 'clueTotal',
    'slayerTasks', 'collectionTotal', 'castleRating', 'playtime', 'skill:mining', 'boss:vorkath'];
  for (const key of keys) {
    assert.equal(M.showcase(key, bare, SKILLS), null, key);
    assert.equal(M.showcase(key, {}, SKILLS), null, key);
    assert.equal(M.showcase(key, null, SKILLS), null, key);
  }
  for (const key of ['nope', 'constructor', 'skill:nope', 'skill:slayer', 'boss:zulrah', 'boss:', '', null]) {
    assert.equal(M.showcase(key, DATA(), SKILLS), null, String(key));
  }
});

test('formatters', () => {
  assert.equal(M.formatNumber(null), '0');
  assert.equal(M.formatNumber(1234567), (1234567).toLocaleString());
  assert.equal(M.formatShort(null), '0');
  assert.equal(M.formatShort(999), '999');
  assert.equal(M.formatShort(1500), '2K');
  assert.equal(M.formatShort(2_500_000), '2.5M');
  assert.equal(M.formatShort(1_200_000_000), '1.2B');
  assert.equal(M.formatPlaytime(0), '0h');
  assert.equal(M.formatPlaytime(undefined), '0h');
  assert.equal(M.formatPlaytime(75), '1h 15m');
  assert.equal(M.formatPlaytime(1570), '1d 2h');
});

// === Customise editor ===
const UNCHANGED = { kinds: {}, slots: {} };
const NOTHING = { banner: null, frame: null, theme: null, pattern: null, nameStyle: null, effect: null };

test('editorDraft: the saved style as something to edit', () => {
  const data = { donatorRank: 'RUBY', showcaseSlots: 4,
    style: { theme: 'theme_ruby', frame: 'frame_gold', nameStyle: null, showcase: ['totalLevel', 'boss:vorkath'] } };
  assert.deepEqual(M.editorDraft(data, PRESETS),
    { ...NOTHING, theme: 'theme_ruby', frame: 'frame_gold', slots: ['totalLevel', 'boss:vorkath', '', ''], removed: [], changes: UNCHANGED, returns: 'none' });
  assert.deepEqual(M.editorDraft({}, PRESETS), { ...NOTHING, slots: ['', '', ''], removed: [], changes: UNCHANGED, returns: 'none' });
});

test('editorDraft leaves out what the Hub would refuse', () => {
  const style = { theme: 'theme_gone', frame: 'theme_ruby', effect: 'effect_snow', pattern: 5,
    showcase: ['totalLevel', 'totalLevel', null, 'playtime', 'pvpRating', 'clueTotal'] };
  assert.deepEqual(M.editorDraft({ donatorRank: null, showcaseSlots: 3, style }, PRESETS),
    { ...NOTHING, slots: ['totalLevel', 'playtime', 'pvpRating'], removed: ['theme_ruby', 'theme_gone', '5', 'Snow', 'Clues Completed'], changes: UNCHANGED, returns: 'none' });
});

test('styleBody: always all six kinds and the showcase', () => {
  assert.deepEqual(M.styleBody({ slots: [] }), { ...NOTHING, showcase: [] });
  const body = M.styleBody({ ...NOTHING, theme: 'theme_ruby', slots: ['totalLevel', '', 'boss:vorkath', ''] });
  assert.deepEqual(body, { ...NOTHING, theme: 'theme_ruby', showcase: ['totalLevel', 'boss:vorkath'] });
  assert.deepEqual(Object.keys(body), ['banner', 'frame', 'theme', 'pattern', 'nameStyle', 'effect', 'showcase']);
  assert.equal(JSON.parse(JSON.stringify(M.styleBody({ slots: [] }))).effect, null, 'null survives as JSON');
});

test('styleBody refuses the same stat twice', () => {
  assert.equal(M.styleBody({ ...NOTHING, slots: ['totalLevel', '', 'totalLevel'] }), null);
});

test('slotRank: which rank opens a slot', () => {
  assert.deepEqual([0, 2, 3, 4, 5, 6, 7].map((i) => M.slotRank(i, PRESETS)),
    ['NONE', 'NONE', 'SAPPHIRE', 'DRAGONSTONE', 'DRAGONSTONE', 'ASCENDANT', 'ASCENDANT']);
  assert.equal(M.slotRank(8, PRESETS), null);
  assert.equal(M.slotRank(3, null), null);
});

test('showcaseLabel', () => {
  for (const key of PRESETS.showcaseKeys) assert.equal(M.showcaseLabel(key), M.showcase(key, DATA(), SKILLS).label);
  for (const none of ['nope', 'constructor', null]) assert.equal(M.showcaseLabel(none), null);
});

test('ranks match in any letter case (the Hub sends the stored text as it is)', () => {
  const ruby = PRESETS.presets.find((p) => p.id === 'name_sunset');
  const crown = PRESETS.presets.find((p) => p.id === 'frame_crown');
  for (const rank of ['ruby', 'Ruby', ' rUbY ']) {
    assert.equal(M.unlocked(ruby, rank, PRESETS), true, rank);
    assert.equal(M.unlocked(crown, rank, PRESETS), false, rank);
    assert.equal(M.slotsFor(rank, PRESETS), 4, rank);
  }
  assert.equal(M.unlocked({ rank: 'ruby' }, 'RUBY', PRESETS), true);
  assert.equal(M.slotsFor('ascendant', PRESETS), 8);
  assert.equal(M.slotsFor('Dragonstone', PRESETS), 6);
  assert.equal(M.slotsFor(5, PRESETS), 3);
});

test('editorDraft keeps the style of a player whose rank is stored in lower case', () => {
  const style = { ...NOTHING, theme: 'theme_ruby', frame: 'frame_gold', nameStyle: 'name_sunset', showcase: ['totalLevel'] };
  for (const donatorRank of ['ruby', 'Ruby']) {
    const draft = M.editorDraft({ donatorRank, showcaseSlots: 4, style }, PRESETS);
    assert.deepEqual(M.styleBody(draft), style);
    assert.deepEqual(draft.removed, []);
  }
});

test('editorDraft names every saved choice it has to leave out', () => {
  const style = { theme: 'theme_gone', frame: 'frame_crown', nameStyle: 'name_sunset', effect: 'effect_snow',
    showcase: ['totalLevel', 'playtime', 'skill:mining', 'clueTotal', 'boss:king_black_dragon', 'pvpRating', 'pvpRating'] };
  const draft = M.editorDraft({ donatorRank: 'RUBY', showcaseSlots: 4, style }, PRESETS);
  assert.deepEqual(draft.removed, ['Crown', 'theme_gone', 'Snow', 'King black dragon', 'PvP Rating']);
  assert.equal(draft.nameStyle, 'name_sunset');
  assert.equal('removed' in M.styleBody(draft), false);
});

test('a kept draft: 30 minutes and the same player', () => {
  const changes = { kinds: { theme: 'theme_emerald', effect: null }, slots: { 1: 'playtime' } };
  const now = 1_800_000_000_000;
  const text = M.packDraft('Tester', changes, now);
  assert.deepEqual(M.unpackDraft(text, 'tester', now + 29 * 60_000), changes);
  assert.equal(M.unpackDraft(text, 'Tester', now + 31 * 60_000), null);
  assert.equal(M.unpackDraft(text, 'Other', now), null);
  for (const bad of [null, '', '{', '5', 'null', '{"user":"tester"}', JSON.stringify({ user: 'tester', at: now, changes: 5 }),
    JSON.stringify({ user: 'tester', at: now, changes: { kinds: {} } })]) assert.equal(M.unpackDraft(bad, 'tester', now), null, String(bad));
});

const SAVED = { ...NOTHING, theme: 'theme_ruby', frame: 'frame_gold', nameStyle: 'name_sunset', showcase: ['totalLevel', 'playtime'] };
const RUBY = { donatorRank: 'RUBY', showcaseSlots: 4, style: SAVED };
// What the editor does around a new login: the changes go through sessionStorage as text
const reload = (draft, data = RUBY, catalogue = PRESETS) => M.resumeDraft(M.unpackDraft(M.packDraft('a', draft.changes, 0), 'a', 1), data, catalogue);

test('resumeDraft: what the editor left out by itself comes back with the full catalogue or the right rank', () => {
  const empty = { ...PRESETS, presets: [] };
  const cases = [M.editorDraft(RUBY, empty), M.editorDraft({ ...RUBY, donatorRank: null, showcaseSlots: 1 }, PRESETS)];
  for (const before of cases) {
    assert.equal(before.theme, null);
    assert.ok(before.removed.length >= 3);
    const after = reload(before);
    assert.deepEqual(M.styleBody(after), SAVED);
    assert.deepEqual(after.removed, []);
  }
});

test('resumeDraft keeps the choices of the player, "None" and emptied slots too', () => {
  const draft = M.editorDraft(RUBY, PRESETS);
  M.changePreset(draft, 'theme', 'theme_emerald');
  M.changePreset(draft, 'frame', null);
  M.changeStat(draft, 0, '');
  M.changeStat(draft, 1, 'totalLevel');
  M.changeStat(draft, 3, 'boss:vorkath');
  const after = reload(draft);
  assert.deepEqual(after, draft);
  assert.deepEqual(M.styleBody(after), { ...SAVED, theme: 'theme_emerald', frame: null, showcase: ['totalLevel', 'boss:vorkath'] });
  assert.deepEqual(reload(after), draft, 'and over a second login');
});

test('resumeDraft drops a choice that is not allowed any more: the saved one is back', () => {
  const draft = M.editorDraft({ ...RUBY, donatorRank: 'ASCENDANT', showcaseSlots: 8 }, PRESETS);
  M.changePreset(draft, 'frame', 'frame_crown');
  M.changePreset(draft, 'nameStyle', 'name_gone');
  M.changePreset(draft, 'theme', 'frame_iron');
  M.changeStat(draft, 0, 'noSuchStat');
  M.changeStat(draft, 6, 'clueTotal');
  const after = reload(draft);
  assert.deepEqual(M.styleBody(after), SAVED);
  assert.deepEqual(after.removed, []);
  assert.deepEqual(after.changes, UNCHANGED);
});

test('resumeDraft: the note is about the saved style as it is now, and a stat is never in two slots', () => {
  const draft = M.editorDraft(RUBY, PRESETS);
  M.changeStat(draft, 2, 'clueTotal');
  const now = { ...RUBY, style: { ...SAVED, pattern: 'pattern_regal', showcase: ['clueTotal', 'playtime'] } };
  const after = reload(draft, now);
  assert.deepEqual(after.removed, ['Regal']);
  assert.deepEqual(after.slots, ['', 'playtime', 'clueTotal', '']);
});

test('a preset without a name is noted by its id', () => {
  const catalogue = { ...PRESETS, presets: [{ id: 'frame_new', kind: 'frame', rank: 'ASCENDANT' }] };
  assert.deepEqual(M.editorDraft({ donatorRank: 'RUBY', style: { frame: 'frame_new' } }, catalogue).removed, ['frame_new']);
});

test('canCustomise needs a catalogue with ranks and a preset the page can show', () => {
  assert.equal(M.canCustomise(PRESETS), true);
  for (const bad of [null, {}, { ...PRESETS, presets: [] }, { ...PRESETS, presets: null }, { ...PRESETS, ranks: [] },
    { ...PRESETS, presets: [null, { id: 'a b', kind: 'theme' }, { id: 'banner_x', kind: 'banner', image: 'x.jpg' }] }]) {
    assert.equal(M.canCustomise(bad), false);
  }
});

// The Hub cleans the style it sends; what it took out is in styleHidden, for the owner only
const CLEANED = () => ({ donatorRank: 'EMERALD', showcaseSlots: 4,
  style: { ...NOTHING, theme: 'theme_emerald', showcase: ['totalLevel'] },
  styleHidden: { presets: [{ kind: 'frame', id: 'frame_crown' }, { kind: 'effect', id: 'effect_motes' }], showcase: ['boss:vorkath', 'playtime'] } });

test('editorDraft names what the Hub has hidden', () => {
  const draft = M.editorDraft(CLEANED(), PRESETS);
  assert.deepEqual(draft.removed, ['Crown', 'Motes', 'Vorkath', 'Playtime']);
  assert.equal(draft.returns, 'all');
  assert.deepEqual(M.styleBody(draft), CLEANED().style, 'a save still sends only what is allowed');
  const resumed = M.resumeDraft({ kinds: { theme: null }, slots: {} }, CLEANED(), PRESETS);
  assert.deepEqual(resumed.removed, draft.removed);
  assert.equal(resumed.returns, 'all');
});

test('editorDraft: a hidden preset the catalogue does not have is named by its id, and no rank brings it back', () => {
  const data = { ...CLEANED(), styleHidden: { presets: [{ kind: 'frame', id: 'frame_old' }] } };
  const draft = M.editorDraft(data, PRESETS);
  assert.deepEqual(draft.removed, ['frame_old']);
  assert.equal(draft.returns, 'none');
});

test('editorDraft ignores hidden entries it cannot trust', () => {
  const styles = [null, 5, 'x', [], {}, { presets: 'x', showcase: 5 },
    { presets: [null, 5, {}, { kind: 'showcase', id: 'frame_crown' }, { kind: 'constructor', id: 'frame_crown' }, { kind: 'frame', id: '<b>x' },
      { kind: 'frame', id: 5 }], showcase: [null, 5, {}, 'boss:<b>', 'nope', 'constructor', ''] }];
  for (const styleHidden of styles) {
    const draft = M.editorDraft({ ...CLEANED(), styleHidden }, PRESETS);
    assert.deepEqual(draft.removed, [], JSON.stringify(styleHidden));
    assert.equal(draft.returns, 'none');
  }
});

test('editorDraft: a hidden stat is named once, and not when a slot still shows it', () => {
  const data = { ...CLEANED(), styleHidden: { showcase: ['totalLevel', 'playtime', 'playtime'] } };
  assert.deepEqual(M.editorDraft(data, PRESETS).removed, ['Playtime']);
});

test('editorDraft: which hidden choices a higher rank brings back', () => {
  const returns = (presets, showcase, style = {}) => M.editorDraft({ ...CLEANED(), style, styleHidden: { presets, showcase } }, PRESETS).returns;
  const locked = { kind: 'frame', id: 'frame_crown' };
  const retired = { kind: 'theme', id: 'theme_old' };
  assert.equal(returns([locked], ['playtime']), 'all');
  assert.equal(returns([locked, retired]), 'some');
  assert.equal(returns([retired], ['playtime']), 'some');
  assert.equal(returns([retired]), 'none');
  assert.equal(returns([locked], [], { theme: 'theme_gone' }), 'some', 'a retired one still in the style counts too');
});

test('resumeDraft keeps the saved showcase when a stat was put in a slot that is gone', () => {
  const eight = ['totalLevel', 'combatLevel', 'pvpRating', 'clueTotal', 'playtime', 'slayerTasks', 'castleRating', ''];
  const draft = M.editorDraft({ donatorRank: 'ASCENDANT', showcaseSlots: 8, style: { showcase: eight } }, PRESETS);
  M.changeStat(draft, 0, '');
  M.changeStat(draft, 7, 'totalLevel');
  M.changePreset(draft, 'theme', 'theme_ruby');
  const now = { donatorRank: 'RUBY', showcaseSlots: 4, style: { showcase: eight.slice(0, 4) } };
  const after = reload(draft, now);
  assert.deepEqual(after.slots, eight.slice(0, 4));
  assert.deepEqual(after.changes, { kinds: { theme: 'theme_ruby' }, slots: {} });

  // Emptying a slot that is gone loses nothing
  const emptied = M.editorDraft({ donatorRank: 'ASCENDANT', showcaseSlots: 8, style: { showcase: eight } }, PRESETS);
  M.changeStat(emptied, 0, 'renownPoints');
  M.changeStat(emptied, 6, '');
  assert.deepEqual(reload(emptied, now).slots, ['renownPoints', 'combatLevel', 'pvpRating', 'clueTotal']);
});
