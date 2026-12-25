/* Adventurers: Combat tab, boss kills, Slayer, clues, PvP rating and Castle Royale. */
(function () {
    'use strict';

    const { escapeHtml, section, empty, tile, tiles, summaryNote } = Profile;
    const { formatNumber } = ProfileModel;

    function render(box, data) {
        const eco = Profile.eco(data);
        const sum = eco.summary;
        // Bosses and PvP are live. The rest comes from the summary, so its note sits right above
        // (and stands in for those sections when there is no summary)
        box.innerHTML = `
            ${bosses(eco.bossKills || [])}
            ${pvp(eco.pvp)}
            ${summaryNote(eco)}
            ${sum ? slayer(sum.slayer) + clues(sum.clues) + castle(sum.castle) : ''}`;
    }

    function bosses(list) {
        if (!list.length) return section('Bosses', empty('No kills yet'));
        const kills = list.reduce((sum, b) => sum + (Number(b.kills) || 0), 0);
        // One heading per column of the list; phones have one column
        const head = '<div class="pf-boss-head"><span>Best time</span><span>Kills</span></div>';
        return section('Bosses', `
            <div class="kc-grid pf-boss-heads">${list.length > 1 ? head + head : head}</div>
            <div class="kc-grid">${list.map(b => Profile.bossRow(b, true)).join('')}</div>`,
            `${formatNumber(kills)} kills`);
    }

    function slayer(s) {
        return section('Slayer', !s ? empty() : tiles([
            tile(formatNumber(s.tasks), 'Tasks', '/shared/sprites/skills/slayer.png'),
            tile(formatNumber(s.streak), 'Streak'),
            tile(formatNumber(s.bestStreak), 'Best streak'),
            tile(formatNumber(s.points), 'Points'),
            tile(formatNumber(s.pointsEarned), 'Points earned'),
        ], 5));
    }

    function clues(list) {
        if (!list || !list.length) return section('Clue scrolls', empty());
        const done = list.reduce((sum, c) => sum + (Number(c.done) || 0), 0);
        return section('Clue scrolls', tiles(list.map(c => tile(formatNumber(c.done), c.tier)), 6),
            `${formatNumber(done)} done`);
    }

    function pvp(p) {
        return section('PvP rating', !p ? empty('No ranked fights yet') : tiles([
            tile(p.ranked ? escapeHtml(p.tier) : 'Unranked', 'Tier'),
            tile(formatNumber(p.rating), 'Rating'),
            tile(formatNumber(p.best), 'Best'),
            tile(formatNumber(p.fights), 'Fights'),
            tile(formatNumber(p.wins), 'Wins'),
            tile(formatNumber(p.titles), 'Tournaments won'),
        ], 6));
    }

    function castle(c) {
        if (!c) return section('Castle Royale', empty());
        const games = (Number(c.won) || 0) + (Number(c.lost) || 0);
        return section('Castle Royale', tiles([
            tile(escapeHtml(c.rank), 'Rank'),
            tile(formatNumber(c.rating), 'Rating'),
            tile(formatNumber(c.streak), 'Streak'),
            tile(formatNumber(c.won), 'Won'),
            tile(formatNumber(c.lost), 'Lost'),
            tile(games ? `${Math.round(c.won / games * 100)}%` : '—', 'Win rate'),
        ], 6));
    }

    Profile.tabs.combat = { render };
})();
