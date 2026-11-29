import { evaluateHand, evaluateStandingHand, getTableEdge, getVisibleRemainingCounts, currentLegalActions } from '../engine'
import type { ActionOdds, GameState, VisibleShoeStats } from '../engine'

/**
 * Everything here is derived from player-visible information only: exposed table cards,
 * the discard tray and a published peek result. The hole card and the shoe's order and
 * contents are never read. The odds shown are deliberately move-neutral ("if you stand",
 * "if you hit") so the HUD cannot reveal the best play in Training Mode.
 */
export interface LiveHandOdds {
  /** Outcome odds if the hand stands now. */
  readonly stand: ActionOdds
  /** Chance the very next card busts the hand, or null when hitting is not legal. */
  readonly hitBust: number | null
  readonly total: number
  readonly soft: boolean
}

export function nextDrawBustProbability(cards: GameState['seats'][number]['hands'][number]['cards'],
  rankProbabilities: VisibleShoeStats['rankProbabilities']): number {
  let bust = 0
  for (const rank of Object.keys(rankProbabilities) as Array<keyof typeof rankProbabilities>) {
    if (evaluateHand([...cards, { rank, suit: 'spades' }]).bust) bust += rankProbabilities[rank]
  }
  return bust
}

export function liveHandOdds(state: GameState): LiveHandOdds | null {
  if ((state.phase !== 'player_turn' && state.phase !== 'early_surrender') || !state.turn || !state.dealer[0]) return null
  const seat = state.seats[state.turn.seat]!
  const hand = seat.hands[state.turn.hand]!
  const remaining = getVisibleRemainingCounts(state.shoe, state.rules)
  const stand = evaluateStandingHand({
    hand, dealerUpcard: state.dealer[0], rules: state.rules, remaining, peekCleared: state.peek === 'clear',
    splitsUsed: seat.splitsUsed, extraWagers: Math.floor(seat.balanceTicks / hand.wagerTicks),
    surrenderWindow: state.phase === 'early_surrender' ? 'early' : 'late',
  })
  const canHit = currentLegalActions(state).includes('hit')
  const score = evaluateHand(hand.cards, hand.fromSplit)
  return { stand, total: score.total, soft: score.soft,
    hitBust: canHit ? nextDrawBustProbability(hand.cards, remaining.rankProbabilities) : null }
}

export interface HudData {
  readonly houseEdge: number
  readonly playerRtp: number
  readonly shoe: VisibleShoeStats
  readonly live: LiveHandOdds | null
}

/** `shown` is the state the player currently sees (it lags while cards are still being revealed). */
export function hudData(shown: GameState, live: LiveHandOdds | null): HudData {
  const { houseEdge, playerRtp } = getTableEdge(shown.rules)
  return { houseEdge, playerRtp, shoe: getVisibleRemainingCounts(shown.shoe, shown.rules), live }
}

export const pct = (p: number, digits = 1) => `${(p * 100).toFixed(digits)}%`
export const signed = (n: number, digits = 1) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(digits)}`
