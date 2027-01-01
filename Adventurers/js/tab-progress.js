/* Adventurers: Progress tab, everything the game server's summary says about the account. */
(function () {
    'use strict';

    const { SKILLS, escapeHtml, gradeBadge, skillByName, section, empty, tile, tiles, bar, summaryNote } = Profile;
    const { formatNumber, safeColour } = ProfileModel;

    function render(box, data) {
        const eco = Profile.eco(data);
        const sum = eco.summary;
        box.innerHTML = summaryNote(eco) + (!sum ? '' : `
            <div class="two-col pf-two-col">
                <div>
                    ${achievements(sum.achievements)}
                    ${battlePass(sum.battlePass)}
                    ${titles(sum.titles, sum.title)}
                </div>
                ${quests(sum.quests, sum.regionTasks)}
            </div>
            ${renown(sum.renown)}
            ${capes(sum.capes)}
            ${pets(sum.pets)}
            ${collection(sum.collection)}`);
    }

    function achievements(a) {
        if (!a) return section('Achievements', empty());
        const latest = !a.latest ? '' : line('Latest',
            `${escapeHtml(a.latest.name)}${a.latest.tier ? ` <span class="pf-tag">${escapeHtml(a.latest.tier)}</span>` : ''}`);
        return section('Achievements', bar('Completed', a.done, a.total, latest), `${formatNumber(a.points)} points`);
    }

    function quests(q, regionTasks) {
        const parts = [];
        if (q) {
            const list = (q.list || []).map(quest => `
                <li class="${quest.done ? 'done' : ''}"><span class="pf-check" aria-hidden="true"></span>${escapeHtml(quest.name)}<span class="pf-quest-state">${quest.done ? 'Done' : 'Not done'}</span></li>`);
            parts.push(bar('Completed', q.done, q.total, list.length ? `<ul class="pf-quests">${list.join('')}</ul>` : ''));
        }
        if (regionTasks) parts.push(bar('Region tasks', regionTasks.done, regionTasks.total));
        return section('Quests', parts.length ? `<div class="progress-grid">${parts.join('')}</div>` : empty());
    }

    function battlePass(b) {
        return section('Battle Pass', !b ? empty('No season yet') : bar('Level', b.level, b.max),
            b ? escapeHtml(b.season) : '');
    }

    function titles(t, active) {
        const title = !active || !active.text ? '' : line('Active',
            `<span style="color:${safeColour(active.colour, 'inherit')}">${escapeHtml(active.text)}</span>`);
        if (!t && !title) return section('Titles', empty());
        return section('Titles', t ? bar('Unlocked', t.unlocked, t.total, title) : `<div class="progress-item">${title}</div>`);
    }

    function line(label, value) {
        return `<div class="pf-line"><span>${label}</span><strong>${value}</strong></div>`;
    }

    function renown(r) {
        if (!r) return section('Renown', empty());
        const cells = (r.skills || []).map(s => {
            const skill = skillByName(s.skill);
            return `
                <div class="skill-row">
                    ${skill ? `<img class="skill-icon" src="${skill.icon}" alt="">` : '<span class="skill-icon"></span>'}
                    <div class="skill-info"><div class="skill-name pf-bright">${escapeHtml(s.skill)}</div></div>
                    ${gradeBadge(s.tier, true)}
                </div>`;
        });
        return section('Renown', cells.length ? `<div class="pf-cells">${cells.join('')}</div>` : empty(),
            `${formatNumber(r.points)} points`);
    }

    // `max` is every skill at 99, not the cape itself
    function capes(c) {
        if (!c) return section('Mastery capes', empty());
        const claimed = new Set((c.mastery || []).map(skillByName).filter(Boolean));
        const skills = SKILLS.filter(s => s.key !== 'taming'); // no mastery cape yet
        const icons = skills.map(s => {
            const state = claimed.has(s) ? 'Claimed' : 'Not claimed';
            return `<div class="pf-cape ${claimed.has(s) ? 'lit' : ''}" title="${state}"><img src="${s.icon}" alt="${state}"><span>${s.name}</span></div>`;
        });
        return section('Mastery capes', `<div class="pf-capes">${icons.join('')}</div>`,
            `${claimed.size} / ${skills.length}${c.max ? ' <span class="pf-tag">Maxed</span>' : ''}`);
    }

    function pets(p) {
        return section('Pets', !p ? empty() : tiles([
            tile(`${formatNumber(p.owned)}<span class="pf-of"> / ${formatNumber(p.total)}</span>`, 'Owned'),
            tile(formatNumber(p.level), 'Kindred level'),
            tile(escapeHtml(p.form), 'Kindred form'),
        ], 3));
    }

    function collection(c) {
        if (!c) return section('Collection log', empty());
        const logs = (c.logs || []).filter(l => l.total > 0).map(l => `
            <div class="kc-row pf-log ${l.total > 0 && l.got >= l.total ? 'done' : ''}">
                <span class="kc-name pf-bright">${escapeHtml(l.name)}</span>
                <span class="kc-value">${formatNumber(l.got)} / ${formatNumber(l.total)}</span>
            </div>`);
        return section('Collection log', bar('Items found', c.got, c.total)
            + (logs.length ? `<div class="kc-grid pf-logs">${logs.join('')}</div>` : ''));
    }

    Profile.tabs.progress = { render };
})();
