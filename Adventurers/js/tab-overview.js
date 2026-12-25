/* Adventurers: Overview tab, the short version of everything. */
(function () {
    'use strict';

    const { escapeHtml, gradeBadge, isOwner, section, empty, tile, tiles, bar, hasEco, MAX_TOTAL, NO_ECO, SKILLS } = Profile;
    const { formatNumber, formatShort } = ProfileModel;
    const TOP_BOSSES = 5;

    function render(box, data) {
        box.innerHTML = `
            <div id="showcase">${showcase(data)}</div>
            ${hasEco(data) ? economy(Profile.eco(data)) : section('Economy', empty(NO_ECO))}`;

        const customise = box.querySelector('.pf-customise');
        if (customise) customise.addEventListener('click', () => Profile.openEditor());
    }

    // The player's picked stats; a pick this profile has no value for is left out
    function showcase(data) {
        const cards = ProfileModel.showcaseKeys(data).map(key => card(key, ProfileModel.showcase(key, data, SKILLS))).filter(Boolean);
        if (cards.length) return `<div class="pf-showcase ${cards.length > 6 || cards.length === 4 ? 'pf-by-four' : ''}">${cards.join('')}</div>`;
        // The Hub could not read the style: the player may well have picks, so don't ask for new ones
        if (!isOwner(data) || Profile.styleUnavailable) return '';
        // Profile.openEditor comes with the Customise editor
        return `
            <div class="pf-pin">
                <span>Pin your best stats</span>
                ${Profile.openEditor ? '<button type="button" class="pf-customise">Customise</button>' : ''}
            </div>`;
    }

    const UNITS = { boss: 'kills', skill: 'level' };

    function card(key, stat) {
        if (!stat) return '';
        const unit = UNITS[key.split(':')[0]];
        return `
            <div class="pf-card">
                <span class="pf-card-icon" aria-hidden="true">${stat.icon ? `<img src="${escapeHtml(stat.icon)}" alt="">` : '<span class="pf-card-gem"></span>'}</span>
                <div class="pf-card-text">
                    <div class="pf-card-value">${escapeHtml(stat.value)}${unit ? `<small>${unit}</small>` : ''}</div>
                    <div class="pf-card-label">${escapeHtml(stat.label)}</div>
                </div>
            </div>`;
    }

    function economy(eco) {
        const bosses = eco.bossKills || [];
        return `
            ${levelTiles(eco)}
            <div class="two-col pf-two-col">
                ${section('Top bosses', bosses.length
                    ? `<div class="kc-grid pf-one-col">${bosses.slice(0, TOP_BOSSES).map(b => Profile.bossRow(b)).join('')}</div>`
                    : empty(), bosses.length > TOP_BOSSES ? '<a href="#combat">All bosses</a>' : '')}
                ${section('Progress', eco.summary ? progress(eco.summary) : empty(Profile.NO_SUMMARY))}
            </div>`;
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

    Profile.tabs.overview = { render };
})();
