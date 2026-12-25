/* Adventurers: Overview tab, the short version of everything. */
(function () {
    'use strict';

    const { escapeHtml, gradeBadge, isOwner, section, empty, tile, tiles, bar, MAX_TOTAL } = Profile;
    const { formatNumber, formatShort } = ProfileModel;
    const TOP_BOSSES = 5;

    function render(box, data) {
        const eco = Profile.eco(data);
        const bosses = eco.bossKills || [];
        box.innerHTML = `
            <div id="showcase"></div>
            ${levelTiles(eco)}
            <div class="two-col pf-two-col">
                ${section('Top bosses', bosses.length
                    ? `<div class="kc-grid pf-one-col">${bosses.slice(0, TOP_BOSSES).map(b => Profile.bossRow(b)).join('')}</div>`
                    : empty(), bosses.length > TOP_BOSSES ? '<a href="#combat">All bosses</a>' : '')}
                ${section('Progress', eco.summary ? progress(eco.summary) : empty(Profile.NO_SUMMARY))}
            </div>
            ${clan(data)}`;
    }

    function levelTiles(eco) {
        const rank = eco.overallRank ? `#${formatNumber(eco.overallRank)}` : '—';
        return tiles([
            tile(`${rank} ${gradeBadge(eco.overallGrade)}`, 'Overall rank'),
            tile(`${formatNumber(eco.totalLevel)}<span class="pf-of"> / ${formatNumber(MAX_TOTAL)}</span>`, 'Total level', '/shared/sprites/total-level.png'),
            tile(formatShort(eco.totalXp), 'Total XP'),
            tile(formatNumber(eco.combatLevel || 3), 'Combat level', '/shared/sprites/combat-level.png'),
        ], 4);
    }

    function progress(summary) {
        const { achievements, quests, renown } = summary;
        const rows = [];
        if (achievements) {
            rows.push(bar('Achievements', achievements.done, achievements.total));
            rows.push(row('Achievement points', formatNumber(achievements.points)));
        }
        if (quests) rows.push(bar('Quests', quests.done, quests.total));
        if (renown) rows.push(row('Renown points', formatNumber(renown.points)));
        return rows.length ? `<div class="progress-grid">${rows.join('')}</div>` : empty();
    }

    function row(label, value) {
        return `
            <div class="progress-item pf-row">
                <span class="progress-label">${escapeHtml(label)}</span>
                <span class="progress-count">${value}</span>
            </div>`;
    }

    // `clan` is null when there is none or this viewer may not see it; only the owner and staff get `clanPublic`
    function clan(data) {
        if (!data.clan) return section('Clan', empty('No clan'));
        const hidden = data.clanPublic === false
            ? (isOwner(data) ? 'Only you can see this' : 'Hidden from other players') : '';
        return section('Clan', `
            <div class="progress-item pf-row">
                <span class="progress-label">${escapeHtml(data.clan.name)}${data.clan.tag ? ` <span class="pf-tag">${escapeHtml(data.clan.tag)}</span>` : ''}</span>
                <span class="progress-count">${escapeHtml(data.clan.rank)}</span>
            </div>`, hidden);
    }

    Profile.tabs.overview = { render };
})();
