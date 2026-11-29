import { TICKS_PER_MINOR_UNIT } from '../engine'
import type { DecisionAction, DecisionEvaluation, Outcome } from '../engine'
import { MISTAKE_EPSILON } from './coach'

/** One session of the human player's results. Money is held as integer ledger ticks. */
export interface SessionStats {
  readonly hands: number
  readonly wins: number
  readonly losses: number
  readonly pushes: number
  readonly blackjacks: number
  readonly netTicks: number
  readonly decisions: number
  readonly optimalDecisions: number
  /** Expected value given up by mistakes, in dollars (EV loss as a share of the bet, times the bet). */
  readonly evLostDollars: number
}

export const EMPTY_STATS: SessionStats = Object.freeze({
  hands: 0, wins: 0, losses: 0, pushes: 0, blackjacks: 0, netTicks: 0,
  decisions: 0, optimalDecisions: 0, evLostDollars: 0,
})

export interface SettledHand { readonly outcome: Outcome; readonly netTicks: number }

/**
 * Add one finished round. A natural counts as a blackjack, not a win. A surrender is a loss.
 * Voided hands (shoe ran out) were never played, so they are skipped entirely.
 */
export function recordRound(stats: SessionStats, hands: readonly SettledHand[]): SessionStats {
  let next = stats
  for (const hand of hands) {
    if (hand.outcome === 'void') continue
    next = {
      ...next,
      hands: next.hands + 1,
      wins: next.wins + (hand.outcome === 'win' ? 1 : 0),
      losses: next.losses + (hand.outcome === 'loss' || hand.outcome === 'surrender' ? 1 : 0),
      pushes: next.pushes + (hand.outcome === 'push' ? 1 : 0),
      blackjacks: next.blackjacks + (hand.outcome === 'blackjack' ? 1 : 0),
      netTicks: next.netTicks + hand.netTicks,
    }
  }
  return next
}

export interface DecisionResult { readonly optimal: boolean; readonly evLoss: number }

/** Compare a chosen move with the best legal move. Null when there is nothing to grade. */
export function gradeDecision(evaluation: DecisionEvaluation | null, action: DecisionAction): DecisionResult | null {
  if (!evaluation?.bestAction) return null
  const evLoss = evaluation.evLossFor(action)
  if (evLoss === null) return null
  return { optimal: evLoss <= MISTAKE_EPSILON, evLoss }
}

/** `wagerDollars` is the stake of the hand being played; it turns the unit EV loss into dollars. */
export function recordDecision(stats: SessionStats, result: DecisionResult | null, wagerDollars: number): SessionStats {
  if (!result) return stats
  return {
    ...stats,
    decisions: stats.decisions + 1,
    optimalDecisions: stats.optimalDecisions + (result.optimal ? 1 : 0),
    evLostDollars: stats.evLostDollars + (result.optimal ? 0 : result.evLoss * wagerDollars),
  }
}

export const netDollars = (stats: SessionStats) => stats.netTicks / TICKS_PER_MINOR_UNIT

/** Fraction 0–1, or null before the first decision so the UI can show a dash instead of 0%. */
export function accuracy(stats: SessionStats): number | null {
  return stats.decisions === 0 ? null : stats.optimalDecisions / stats.decisions
}

export function formatAccuracy(stats: SessionStats): string {
  const value = accuracy(stats)
  return value === null ? '—' : `${(value * 100).toFixed(1)}%`
}

/** Signed dollars with a real minus sign, e.g. +$12.50 or −$3. */
export function formatNet(dollars: number): string {
  const sign = dollars > 0 ? '+' : dollars < 0 ? '−' : ''
  const abs = Math.abs(dollars)
  return `${sign}$${Number.isInteger(abs) ? abs.toLocaleString('en-US') : abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export const formatEvLost = (dollars: number) => `$${dollars.toFixed(2)}`
