/*
 * Discord linking result page (elderos.io/pages/discord.html).
 *
 * The Hub redirects here after the Discord OAuth callback with
 *   ?discord=linked
 *   ?discord=cancelled
 *   ?discord=error&reason=expired|already_linked|discord_unavailable|invalid_request|internal
 * All text is set with textContent; query values are only used as lookup keys.
 */
(function () {
    'use strict';

    var RESULTS = {
        linked: {
            state: 'linked',
            title: 'Discord Linked',
            message: 'Your Discord account is now linked to your Elderos account.',
            hint: 'You can close this tab and return to the launcher — it will update in a few seconds.'
        },
        cancelled: {
            state: 'none',
            title: 'Linking Cancelled',
            message: "You didn't approve the request on Discord, so nothing was changed.",
            hint: 'To try again, choose Link Discord in the launcher.'
        }
    };

    var ERRORS = {
        expired: "This linking request has expired or was already used. Requests are valid for 10 minutes and can only be used once.",
        already_linked: 'That Discord account is already linked to a different Elderos account. Unlink it from that account first, or sign in to Discord with a different account.',
        discord_unavailable: "We couldn't reach Discord to confirm your account. Please try again in a few minutes.",
        invalid_request: 'The response from Discord was incomplete.',
        internal: 'Something went wrong on our side.'
    };

    function render(result) {
        var card = document.getElementById('linkResult');
        if (!card) return;
        card.setAttribute('data-state', result.state);
        document.getElementById('linkResultTitle').textContent = result.title;
        document.getElementById('linkResultMessage').textContent = result.message;
        document.getElementById('linkResultHint').textContent = result.hint;
        document.title = result.title + ' — Elderos';
    }

    var params = new URLSearchParams(window.location.search);
    var status = params.get('discord');

    if (status === 'linked' || status === 'cancelled') {
        render(RESULTS[status]);
    } else if (status === 'error') {
        var reason = params.get('reason');
        var message = Object.prototype.hasOwnProperty.call(ERRORS, reason) ? ERRORS[reason] : ERRORS.internal;
        render({
            state: 'error',
            title: 'Linking Failed',
            message: message,
            hint: 'Start linking again from the launcher. If it keeps failing, contact us on Discord.'
        });
    }
})();
