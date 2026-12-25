/* Adventurers: Casino tab, the player's casino record. Loaded when the tab is first opened. */
(function () {
    'use strict';

    const { escapeHtml, fetchPart, ONLY_YOU } = Profile;
    const { formatNumber, formatShort } = ProfileModel;

    // Games the site does not know yet still show, by the name the game server gave them
    const CASINO_GAMES = { slots: ['🎰', 'Slot machines'], blackjack: ['🃏', 'Blackjack'], roulette: ['🎡', 'Roulette'], poker: ['♠️', 'Poker'], flower: ['🌷', 'Flower poker'], beetles: ['🪲', 'Beetle race'] };

    function render(box) {
        box.innerHTML = '';
    }

    async function load(box, data) {
        const message = text => { box.innerHTML = `<div class="market-message">${escapeHtml(text)}</div>`; };
        if (!box.firstChild) message('Loading...');
        try {
            const res = await fetchPart(data, 'casino');
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            renderCasino(box, message, data, await res.json());
            return true;
        } catch (err) {
            console.error('Casino record failed:', err);
            message('Failed to load the casino record. Please try again.');
            return false;
        }
    }

    function renderCasino(box, message, data, casino) {
        if (!casino.visible) {
            message(`${data.username} keeps their casino record private.`);
            return;
        }
        const hidden = casino.public ? '' : ONLY_YOU;
        const games = casino.games.filter(g => g.market === 'economy');
        const all = games.find(g => g.game === 'all');
        if (!all) {
            message(`${data.username} hasn't played at the casino yet.`);
            box.insertAdjacentHTML('afterbegin', hidden);
            return;
        }
        box.innerHTML = `${hidden}
            <div class="casino-hero">
                <div class="casino-profit">
                    <div class="casino-label">Profit</div>
                    <div class="casino-profit-value ${profitClass(all.profit)}" title="${formatNumber(all.profit)} coins">${formatProfit(all.profit)}</div>
                </div>
                <div class="casino-stats">
                    ${casinoStat('Total games', formatNumber(all.games))}
                    ${casinoStat('Total bet', formatShort(all.bet), all.bet)}
                    ${casinoStat('Total gains', formatShort(all.won), all.won, 'up')}
                    ${casinoStat('Total losses', formatShort(all.lost), all.lost, 'down')}
                    ${casinoStat('Biggest win', formatShort(all.bestWin), all.bestWin, 'gold')}
                </div>
            </div>
            <div class="section">
                <div class="section-head"><span class="section-title">By game</span></div>
                <div class="casino-games">${games.filter(g => g !== all).map(casinoGame).join('')}</div>
            </div>`;
    }

    function casinoStat(label, value, coins, tone = '') {
        return `
            <div class="casino-stat"${coins == null ? '' : ` title="${formatNumber(coins)} coins"`}>
                <div class="casino-stat-value ${tone}">${value}</div>
                <div class="casino-label">${label}</div>
            </div>`;
    }

    function casinoGame(g) {
        const [icon, name] = CASINO_GAMES[g.game] || ['🎲', g.game.charAt(0).toUpperCase() + g.game.slice(1)];
        const cell = (label, value, tone = '') => `<div><span class="casino-label">${label}</span><strong class="${tone}">${value}</strong></div>`;
        return `
            <div class="casino-game">
                <div class="casino-game-name"><span>${icon}</span>${escapeHtml(name)}</div>
                <div class="casino-game-cells">
                    ${cell('Games', formatNumber(g.games))}
                    ${cell('Bet', formatShort(g.bet))}
                    ${cell('Gains', formatShort(g.won), 'up')}
                    ${cell('Losses', formatShort(g.lost), 'down')}
                    ${cell('Best win', formatShort(g.bestWin), 'gold')}
                    ${cell('Profit', formatProfit(g.profit), profitClass(g.profit))}
                </div>
            </div>`;
    }

    function formatProfit(coins) {
        return (coins > 0 ? '+' : coins < 0 ? '-' : '') + formatShort(Math.abs(coins));
    }

    function profitClass(coins) {
        return coins > 0 ? 'up' : coins < 0 ? 'down' : '';
    }

    Profile.tabs.casino = { render, load };
})();
