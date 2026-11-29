import { evaluateActions } from './odds'
import type { ActionEvaluation, DecisionAction, OddsInput, OddsOptions } from './odds'
import type { GameState } from './game'
import type { DeckCount, Rules } from './types'

// Calibration in fractions of the original bet. This is a baseline model, not a full-shoe simulation.
const DECK_DELTA: Readonly<Record<DeckCount, number>> = {
  1: -0.0048, 2: -0.0021, 3: -0.0012, 4: -0.0007, 6: 0, 8: 0.0002, unlimited: 0.0009,
}
const BASE_EDGE = 0.0042

export function getTableEdge(rules: Rules) {
  const n = rules.deckCount === 'unlimited' ? Infinity : rules.deckCount * 52
  // Change in profit only applies to player naturals that do not tie a dealer natural.
  const playerNatural = 2 * (1 / 13) * (Number.isFinite(n) ? (n * 4 / 13) / (n - 1) : 4 / 13)
  const dealerNaturalGivenPlayer = Number.isFinite(n)
    ? 2 * (n / 13 - 1) * (n * 4 / 13 - 1) / ((n - 2) * (n - 3)) : 8 / 169
  const adjustments = {
    deckCount: DECK_DELTA[rules.deckCount],
    blackjackPayout: (1.5 - rules.blackjackPayout) * playerNatural * (1 - dealerNaturalGivenPlayer),
    dealerSoft17: rules.dealerSoft17 === 'H17' ? 0.0022 : 0,
    doubleRule: rules.doubleRule === '10-11' ? 0.0018 : rules.doubleRule === '9-11' ? 0.0009 : 0,
    doubleAfterSplit: rules.doubleAfterSplit ? 0 : 0.0014,
    maxSplits: rules.maxSplits === 1 ? 0.0010 : rules.maxSplits === 2 ? 0.0001 : rules.maxSplits === 4 ? -0.00001 : 0,
    resplitAces: rules.resplitAces && rules.maxSplits > 1 ? -0.0007 : 0,
    hitSplitAces: rules.hitSplitAces ? -0.0019 : 0,
    surrender: rules.surrender === 'early' ? -0.0063 : rules.surrender === 'late' ? -0.0008 : 0,
    holeCardRule: rules.holeCardRule === 'european_no_hole_card' ? 0.0011 : 0,
  }
  const houseEdge = BASE_EDGE + Object.values(adjustments).reduce((net, adjustment) => net + adjustment, 0)
  return { houseEdge, playerRtp: 1 - houseEdge, method: 'calibrated_estimate' as const, adjustments }
}

export interface DecisionEvaluation {
  readonly bestAction: DecisionAction | null
  readonly actionEvaluations: readonly ActionEvaluation[]
  /** Net EV given up by using this move rather than the best legal move; null for an illegal move. */
  readonly evLossFor: (action: DecisionAction) => number | null
  readonly coachHint: {
    readonly nudge: { readonly text: string }
    readonly mathBreakdown: { readonly text: string; readonly topMoves: readonly ActionEvaluation[]; readonly evGap: number | null }
    readonly reveal: { readonly text: string; readonly action: DecisionAction | null }
  }
}

const WHY: Record<DecisionAction, string> = {
  hit: 'The value of improving the hand outweighs the risk of busting.',
  stand: 'Keeping this total preserves more value than risking another card or an extra stake.',
  double: 'The value of committing a second stake exceeds the value of the available single-stake plays.',
  split: 'Playing the cards as separate hands produces the highest combined return after counting the additional stakes.',
  surrender: 'Giving up half a stake when surrender applies is better on average than playing out the hand.',
  decline: 'Playing the hand after the early-surrender offer is worth more on average than taking the guaranteed half-stake loss.',
}
const units = (ev: number) => `${ev >= 0 ? '+' : ''}${ev.toFixed(4)} units`

export function evaluateDecision(source: GameState | OddsInput, options?: OddsOptions): DecisionEvaluation {
  const actions = evaluateActions(source, options).sort((a, b) => b.ev - a.ev)
  const [best, second] = actions
  const topMoves = actions.slice(0, 2)
  const evGap = best && second ? best.ev - second.ev : null
  const modeled = topMoves.some(move => move.method === 'composition_model')
  const neutral = 'No player decision is available.'
  const upcard = 'phase' in source ? source.dealer[0] : source.dealerUpcard
  const nudge = upcard?.rank === 'A' || upcard && ['10', 'J', 'Q', 'K'].includes(upcard.rank)
    ? 'The dealer is showing a strong card. Think about how often your total will be enough and what the public peek result rules out.'
    : upcard && ['2', '3', '4', '5', '6'].includes(upcard.rank)
      ? 'The dealer may need several cards to reach a standing total. Weigh that chance against your own risk on the next draw.'
      : 'Compare how often you can improve with how much you risk. The exposed cards affect both chances.'
  return {
    bestAction: best?.action ?? null, actionEvaluations: actions,
    evLossFor: action => {
      const chosen = actions.find(move => move.action === action)
      return best && chosen ? best.ev - chosen.ev : null
    },
    coachHint: {
      nudge: { text: best ? nudge : neutral },
      mathBreakdown: { topMoves, evGap, text: best ? `${topMoves.map(move => `${move.action}: ${units(move.ev)}`).join(' vs. ')} per original stake.${modeled ? ' Includes modeled continuation odds.' : ''}` : neutral },
      reveal: { action: best?.action ?? null, text: best ? second && evGap !== null && evGap < 1e-12
        ? `${best.action} and ${second.action} are effectively tied (${units(best.ev)} each).`
        : `${best.action}: ${WHY[best.action]} Expected net: ${units(best.ev)} per original stake.` : neutral },
    },
  }
}
