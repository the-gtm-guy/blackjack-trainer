import type { ActionEvaluation, DecisionAction, DecisionEvaluation, GameState } from '../engine'

export type CoachTier = 0 | 1 | 2 | 3
export const MAX_TIER: CoachTier = 3
/** One click per tier; saturates at the reveal. */
export const nextTier = (tier: CoachTier): CoachTier => (tier >= MAX_TIER ? MAX_TIER : (tier + 1) as CoachTier)

/** Identifies one decision. The hint tier resets whenever this key changes. */
export function turnKey(state: GameState, round: number): string | null {
  if (!state.turn || (state.phase !== 'player_turn' && state.phase !== 'early_surrender')) return null
  const hand = state.seats[state.turn.seat]!.hands[state.turn.hand]!
  return [round, state.phase, state.turn.seat, state.turn.hand, hand.cards.length, hand.decisions].join(':')
}

export const ACTION_NAME: Record<DecisionAction, string> = {
  hit: 'Hit', stand: 'Stand', double: 'Double', split: 'Split', surrender: 'Surrender', decline: 'Decline surrender',
}
const pct = (p: number) => `${(p * 100).toFixed(1)}%`
export const formatEv = (ev: number) => `${ev >= 0 ? '+' : '−'}${Math.abs(ev * 100).toFixed(2)}% EV`

export interface MoveSummary { readonly action: DecisionAction; readonly name: string; readonly ev: string; readonly win: string; readonly bust: string }
export function summarizeMove(move: ActionEvaluation): MoveSummary {
  return { action: move.action, name: ACTION_NAME[move.action], ev: formatEv(move.ev), win: pct(move.winProb), bust: pct(move.bustProb) }
}

export interface HintSection {
  readonly tier: 1 | 2 | 3
  readonly title: string
  readonly text: string
  readonly moves?: readonly MoveSummary[]
}

/** Sections revealed so far. Tiers stack: tier 2 keeps the nudge, tier 3 keeps both. */
export function hintSections(evaluation: DecisionEvaluation | null, tier: CoachTier): HintSection[] {
  if (!evaluation || !evaluation.bestAction || tier === 0) return []
  const { nudge, mathBreakdown, reveal } = evaluation.coachHint
  const sections: HintSection[] = [{ tier: 1, title: 'Nudge', text: nudge.text }]
  if (tier >= 2) {
    sections.push({ tier: 2, title: 'Math breakdown', text: mathBreakdown.text, moves: mathBreakdown.topMoves.map(summarizeMove) })
  }
  if (tier >= 3) {
    sections.push({ tier: 3, title: reveal.action ? `Best play: ${ACTION_NAME[reveal.action]}` : 'Best play', text: reveal.text })
  }
  return sections
}

export function hintButtonLabel(tier: CoachTier): string {
  return tier === 0 ? 'Hint' : tier === 1 ? 'Show math' : tier === 2 ? 'Reveal' : 'Revealed'
}

/** Smallest net-EV gap treated as a real mistake; the engine treats ties below 1e-12. */
export const MISTAKE_EPSILON = 1e-9

export interface Feedback {
  readonly action: DecisionAction
  readonly best: DecisionAction
  readonly optimal: boolean
  readonly evLoss: number
  readonly label: string
  readonly explanation: string
  readonly moves: readonly MoveSummary[]
}

export function formatEvLoss(evLoss: number): string {
  const points = evLoss * 100
  return points < 0.005 ? 'Suboptimal: <0.01% EV' : `Suboptimal: −${points.toFixed(2)}% EV`
}

/** Call with the evaluation computed before the move was applied. */
export function buildFeedback(evaluation: DecisionEvaluation | null, action: DecisionAction): Feedback | null {
  const best = evaluation?.bestAction
  if (!evaluation || !best) return null
  const evLoss = evaluation.evLossFor(action)
  if (evLoss === null) return null
  const optimal = evLoss <= MISTAKE_EPSILON
  return {
    action, best, optimal, evLoss,
    label: optimal ? 'Optimal Play' : formatEvLoss(evLoss),
    explanation: optimal
      ? evaluation.coachHint.reveal.text
      : `You chose ${ACTION_NAME[action]}. ${evaluation.coachHint.reveal.text}`,
    moves: evaluation.coachHint.mathBreakdown.topMoves.map(summarizeMove),
  }
}
