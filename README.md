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

## Step 2: Live odds and strategy

```ts
import { evaluateDecision, getTableEdge, getVisibleRemainingCounts } from './src/engine'

// state is the GameState returned by the round engine.
const visible = getVisibleRemainingCounts(state.shoe, state.rules)
const { bestAction, actionEvaluations, evLossFor, coachHint } = evaluateDecision(state)
const { houseEdge, playerRtp } = getTableEdge(state.rules)
```

- **Public inputs only:** The unseen pool includes any face-down card. The odds engine never reads the hole card, true remaining counts, or card order. A publicly cleared American peek narrows the possible hole ranks; ENHC does not reserve a card. Finite penetration is an exposed-card percentage (0–100), and Hi-Lo true count uses unseen decks. Unlimited play samples with replacement, with no count or penetration signal.
- **Reading the odds:** EV is net profit in original stakes, before rounding. Win, push, and loss classify net profit, so a split can push as an aggregate even if the resulting hands do not tie individually. A void also has zero net profit. `bustProb` describes the focal hand's hit or double line; it is not the chance that any hand in a split busts. Early surrender is compared against `decline`, which maps to `declineEarlySurrender` in the game engine.
- **Exact vs. modeled:** Finite stand, double, and surrender use without-replacement probabilities. Fast mode also solves hit and split exactly when the unseen pool has at most eight cards. With larger finite pools, it prices the first hit exactly and models additional hits and split branches from the public composition; those results carry `method: 'composition_model'`. Unlimited-mode results are exact for replacement draws. `evaluateDecision(state, { finiteMode: 'exact' })` requests full finite recursion with a state budget; it can be substantially slower, and throws if it exceeds that budget. This analyzes the focal hand and any hands resulting from its split, not the impact of future decisions at other seats or an already-existing sibling hand.
- **Table edge:** `getTableEdge` returns a calibrated baseline estimate with a per-rule breakdown, not an exact simulation of every rule combination or a count-adjusted live RTP. The payout adjustment uses the probability of a player natural that does not push against a dealer natural. The coaching recommendation can differ from a total-only basic strategy chart if the known composition makes another move better.

## Step 3: Simulated players

```ts
import { createSeatConfigs, createGame, placeBotBets, stepBotTurn } from './src/engine'

// Supply a seeded RandomSource for reproducible names, skill mixes, bets and play.
const seats = createSeatConfigs({ botCount: 5, humanSeatIndex: 2, botSkill: 'random_mix',
  bots: [{ skillLevel: 'experienced' }] }, random)
let state = createGame(seats.map(seat => seat.startingBankroll), {}, random)
const betting = placeBotBets(state, seats, random) // human still places their own bet
state = betting.state
// Once the human has bet and dealRound has run, call stepBotTurn during bot turns.
const step = stepBotTurn(state, seats, random)
if (step) state = step.state // { state, seatIndex, action, isBot: true }
```

- Seats have one human and up to five bots. Bot `skillLevel`, name, bankroll, delay, and minimum/maximum wagers can be configured independently; `random_mix` samples each unspecified bot's skill. Delay is metadata, not a timer. Amounts are whole minor units, and seat order must match the bankroll array passed to `createGame`.
- Experienced bots follow `evaluateDecision(state).bestAction`, including its public-card composition model and its documented approximations; this is not a guarantee of perfect full-shoe basic strategy. Moderate and novice decision rules deliberately simulate recognizable mistakes. Novices never surrender. No skill reads the hidden hole card, private shoe counts, or future card order.
- `placeBotBets` leaves existing bets and the human seat untouched, caps each wager to available whole minor units, and sits out broke bots. Optional `{ autoRebuy: true, rebuyAmount: ... }` records external deposits separately in `rebuys`; without a specified amount the bot's starting bankroll is used. A partial bankroll can result in a wager below the configured minimum.
- `stepBotTurn` returns `null` outside a bot decision. It executes one decision, not necessarily one card event: existing engine transitions can automatically deal split-hand cards or advance other hands. An animation layer requiring exactly one card per event will need engine-level event tracing or smaller transition steps. Early-surrender `decline` is a distinct action.
