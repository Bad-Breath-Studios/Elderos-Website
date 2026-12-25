/* Adventurers: Skills tab, every skill's level, xp and grade. */
(function () {
    'use strict';

    const { SKILLS, MAX_TOTAL, gradeBadge, section, empty, hasEco, NO_ECO } = Profile;
    const { formatNumber, formatShort } = ProfileModel;

    function render(box, data) {
        box.innerHTML = section('Skills', hasEco(data) ? renderSkillsGrid(Profile.eco(data).skills) : empty(NO_ECO));
    }

    function renderSkillsGrid(skills) {
        if (!skills) return empty();

        let html = '<div class="skills-grid">';

        for (let i = 0; i < SKILLS.length; i++) {
            const s = SKILLS[i];
            const data = skills[s.key];
            const level = data ? data.level : 1;
            const xp = data ? data.xp : 0;
            const grade = data ? (typeof data.grade === 'number' ? data.grade : 0) : 0;
            const isMaxed = level >= 99;

            html += `
                <div class="skill-row">
                    <img class="skill-icon" src="${s.icon}" alt="${s.name}">
                    <div class="skill-info">
                        <div class="skill-name">${s.name}</div>
                        <div class="skill-xp">${formatNumber(xp)} xp</div>
                    </div>
                    <div class="skill-right">
                        <span class="skill-level ${isMaxed ? 'maxed' : ''}">${level}</span>
                        ${gradeBadge(grade, true)}
                    </div>
                </div>`;
        }

        // Totals cell — fills the empty 3rd slot on the last row
        const overall = skills.overall;
        const totalLevel = overall ? overall.level : 0;
        const totalXp = overall ? overall.xp : 0;

        const atk = (skills.attack || {}).level || 1;
        const str = (skills.strength || {}).level || 1;
        const def = (skills.defence || {}).level || 1;
        const hp = (skills.hitpoints || {}).level || 10;
        const rng = (skills.ranged || {}).level || 1;
        const pray = (skills.prayer || {}).level || 1;
        const mag = (skills.magic || {}).level || 1;
        const base = (def + hp + Math.floor(pray / 2)) / 4;
        const melee = (atk + str) * 0.325;
        const range = rng * 1.5 * 0.325;
        const mage = mag * 1.5 * 0.325;
        const combatLevel = Math.floor(base + Math.max(melee, Math.max(range, mage)));

        html += `
            <div class="skill-totals-cell">
                <span class="skill-totals-val primary">${formatNumber(totalLevel)}</span>
                <span class="skill-totals-label">/ ${formatNumber(MAX_TOTAL)}</span>
                <div class="skill-totals-sep"></div>
                <img src="/shared/sprites/combat-level.png" class="totals-icon" alt="">
                <span class="skill-totals-val">${combatLevel}</span>
                <div class="skill-totals-sep"></div>
                <span class="skill-totals-val xp">${formatShort(totalXp)}</span>
            </div>`;

        html += '</div>';

        return html;
    }

    Profile.tabs.skills = { render };
})();
