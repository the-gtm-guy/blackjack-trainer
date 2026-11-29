# Blackjack Trainer

Realistic Blackjack trainer PWA with live odds, AI tablemates, and customizable rules.

## Step 1: Foundation and Rules Engine

React + TypeScript + Vite with Tailwind CSS v4 and Vitest. The app is intentionally a placeholder: the table UI, PWA manifest, service worker, and offline behavior are outside Step 1.

```sh
npm ci
npm test
npm run build
npm run dev
```

Use Node 20.19+ (Node 20), or 22.12 or newer. The headless API is exported by `src/engine/index.ts`:

```ts
import { createGame, placeBet, dealRound, currentLegalActions, playAction, playDealer } from './src/engine'

let state = createGame([10_000], { surrender: 'late' })
state = dealRound(placeBet(state, 0, 100))
while (state.phase === 'player_turn' && currentLegalActions(state).includes('stand')) {
  state = playAction(state, 'stand')
}
if (state.phase === 'dealer_turn') state = playDealer(state)
```

Open an early surrender window with `surrender: 'early'`; act with `playAction(state, 'surrender')` or `declineEarlySurrender(state)`. Call `nextRound` after settlement; bets are cleared, balances carry over, and the shoe is replaced only if its cut card was reached. Mutating actions return a new snapshot. Pass a seeded random function at creation and to transitions that can draw or reshuffle for reproducible training sessions.

### Table conventions

- **Shoe:** Finite shoes track all 13 ranks and four suits. Remaining counts exclude the hidden hole card, so the full engine state and exact composition are trusted internal data and should not be exposed as a player-view payload. `state.dealer` contains only exposed dealer cards. Unlimited mode samples the 52 suit/rank combinations with replacement and has no finite composition or cut card. If a finite shoe actually runs out during a hand, the round is voided and all wagered funds are returned; the engine never shuffles mid-round.
- **Money:** Starting balances and bets are whole minor units (e.g., cents). State and settlements use integer ticks, ten per minor unit, so a half-cent surrender or 6:5 blackjack can settle without rounding. `returnedTicks` includes the stake; `netTicks` excludes it. A seat must fund an added split or double stake from its uncommitted balance.
- **Splits:** `maxSplits` counts split operations per seat, so three splits means up to four hands. Mixed ten-value cards count as a pair. Split hands receive their next card when they come up for play, and their two-card 21 is not a natural. With hitting split aces disabled, they receive one card each unless a legal resplit is chosen.
- **Dealer and surrender:** American peek is on an ace or ten-value upcard and follows any early-surrender window. European no-hole-card (ENHC) uses the all-bets-lost convention on dealer blackjack, including added double and split stakes. Early surrender takes half even against blackjack; late surrender in ENHC is conditional on no natural. No dealer draw is made solely to compare totals that cannot affect settlement.
- Insurance, side bets, and original-bets-only variants are not implemented.
