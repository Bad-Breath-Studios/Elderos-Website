# Checkout success page — thank-you redesign

Date: 2026-12-18. Page: `Store/checkout-success.html` (store.elderos.io/checkout/success). Approved in chat
(layout as proposed, celebration level "A": fade-in, count-up, a few sparkles). Website only.

## When it applies

Only the credited state (Hub `checkout-status` says `credited: true`). The other states keep their current text
and look: "Payment received / Adding your Eldercoins…" while waiting, "Almost there", "We couldn't find this
payment", "Log in to see your coins". The cancel page is unchanged.

## Layout (credited state)

A new block `#result-success` inside `.result-card`, shown instead of the generic `#result-title` /
`#result-text` / `#result-actions` (those are hidden once credited). Top to bottom:

1. **Artwork** `#success-image`: the image of the biggest package in this checkout —
   `/assets/eldercoins/package_<id>.png` for the highest package id among the paid lines (`Carts.pending.take()`;
   package ids rise with package size). No pending record → `/assets/eldercoins/coins.png`. Image error →
   `coins.png`. A soft gold radial glow sits behind it; decorative (`alt=""`).
2. **Title** "Thank you!" — Cinzel, gold (`var(--gold)`).
3. **Amount** `#success-coins`: large gold `+50,500` with the coin icon (`/assets/coin.png`) before it.
4. **To line** "Eldercoins added to **<username>**" — username from `Auth.getUser().username`, else
   `Auth.getUsername()`; if neither, the line reads "Eldercoins added to your account".
5. **Thanks** "Thank you for supporting Elderos! Every purchase helps keep the servers running and new content
   coming."
6. **Balance strip** — small panel: "New balance" + `#success-balance` "50,500 Eldercoins".
7. **Buttons** — **Spend your coins** (`.btn`, `/#featured`) and **Buy more coins** (`.btn btn-secondary`,
   `/#eldercoins`).

All text set with `textContent`; no `innerHTML`, no inline script (SECURITY.md). CSP unchanged.

## Celebration (A)

- The success block fades and rises in (~400 ms).
- `#success-coins` counts up from 0 to the credited amount over ~1 s (ease-out, `requestAnimationFrame`,
  formatted with `StoreModel.formatCoins`). The element has `aria-hidden="true"` during the count; a
  visually hidden `#success-coins-sr` holds the final "+50,500 Eldercoins" text for screen readers.
- Six small gold sparkles (decorative spans, `aria-hidden`) drift up and fade behind the artwork in a slow loop.
- `prefers-reduced-motion: reduce` → no fade, no count (final number shown at once), no sparkles.

## Files

- `Store/checkout-success.html` — `#result-success` markup; `store.css?v=3`, `checkout-result.js?v=4`.
- `Store/checkout-cancel.html`, `Store/index.html` — `store.css?v=3`.
- `Store/css/store.css` — success block, glow, sparkles, count, balance strip, reduced-motion rules,
  `.sr-only` helper.
- `Store/js/checkout-result.js` — credited branch builds the success view (image choice, username, count-up).

## Testing

`tools/store-e2e/e2e.mjs`, step "success page shows coins once the webhook credits them": wait for
`#result-success` visible instead of the old title text; then check `#success-coins` ends at `+<expected>`
(formatted), `#success-coins-sr` has the final text, `#success-user` is the test username, `#success-balance`
shows the new balance, `#success-image` src contains `package_<highest paid id>.png`, and `#result-title` is
hidden. The rest of the step (cart subtraction, pending record removed, webhook idempotency) is unchanged.
