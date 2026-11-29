import type { Action, Card, Hand, Rank, Rules } from './types'

export function rankValue(rank: Rank): number {
  return rank === 'A' ? 11 : ['10', 'J', 'Q', 'K'].includes(rank) ? 10 : Number(rank)
}

export function evaluateHand(cards: readonly Card[], fromSplit = false) {
  const hardTotal = cards.reduce((sum, { rank }) => sum + (rank === 'A' ? 1 : rankValue(rank)), 0)
  const soft = hardTotal + 10 <= 21 && cards.some(card => card.rank === 'A')
  const total = hardTotal + (soft ? 10 : 0)
  const first = cards[0]
  const second = cards[1]
  return {
    total, hardTotal, soft, bust: total > 21,
    natural: !fromSplit && cards.length === 2 && total === 21,
    pair: cards.length === 2 && !!first && !!second && rankValue(first.rank) === rankValue(second.rank),
  }
}

export interface ActionContext {
  readonly canMatchWager?: boolean
  /** Early offer is separate; late means the table has reached its late-surrender window. */
  readonly surrenderWindow?: 'early' | 'late' | 'closed'
}

export function legalActions(hand: Hand, rules: Rules, splitsUsed: number,
  context: ActionContext = {}): readonly Action[] {
  const evaluation = evaluateHand(hand.cards, hand.fromSplit)
  if (hand.status !== 'playing' || hand.cards.length < 2 || evaluation.bust || evaluation.total === 21) return []
  const firstDecision = hand.cards.length === 2 && hand.decisions === 0
  const maySurrender = firstDecision && !hand.fromSplit
  const window = context.surrenderWindow ?? (rules.surrender === 'late' ? 'late' : 'closed')
  if (window === 'early') return maySurrender && rules.surrender === 'early' ? ['surrender'] : []
  const canMatch = context.canMatchWager ?? true
  const restrictedAces = hand.splitAces && !rules.hitSplitAces
  const canSplit = firstDecision && canMatch && evaluation.pair && splitsUsed < rules.maxSplits
    && (!hand.splitAces || hand.cards[0]?.rank !== 'A' || rules.resplitAces)
  const canDouble = firstDecision && canMatch && (!hand.fromSplit || rules.doubleAfterSplit)
    && (rules.doubleRule === 'any' || (evaluation.total <= 11
      && evaluation.total >= (rules.doubleRule === '9-11' ? 9 : 10)))
  const actions: Action[] = restrictedAces ? ['stand'] : ['hit', 'stand']
  if (!restrictedAces && canDouble) actions.push('double')
  if (canSplit) actions.push('split')
  if (maySurrender && window === 'late' && rules.surrender === 'late') actions.push('surrender')
  return actions
}
