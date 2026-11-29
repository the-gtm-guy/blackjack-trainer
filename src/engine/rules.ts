import type { Rules } from './types'

export const DEFAULT_RULES = Object.freeze({
  deckCount: 6,
  blackjackPayout: 1.5,
  dealerSoft17: 'S17',
  doubleRule: 'any',
  doubleAfterSplit: true,
  maxSplits: 3,
  resplitAces: false,
  hitSplitAces: false,
  surrender: 'none',
  holeCardRule: 'american_peek',
  penetration: 0.75,
} as const satisfies Rules)

export function createRules(overrides: Partial<Rules> = {}): Rules {
  const rules: Rules = { ...DEFAULT_RULES, ...overrides }
  if (![1, 2, 3, 4, 6, 8, 'unlimited'].includes(rules.deckCount)
    || ![1, 1.2, 1.5].includes(rules.blackjackPayout)
    || !['S17', 'H17'].includes(rules.dealerSoft17)
    || !['any', '9-11', '10-11'].includes(rules.doubleRule)
    || ![1, 2, 3, 4].includes(rules.maxSplits)
    || !['none', 'late', 'early'].includes(rules.surrender)
    || !['american_peek', 'european_no_hole_card'].includes(rules.holeCardRule)
    || [rules.doubleAfterSplit, rules.resplitAces, rules.hitSplitAces].some(v => typeof v !== 'boolean')) {
    throw new RangeError('Invalid blackjack rules')
  }
  if (!Number.isFinite(rules.penetration) || rules.penetration < 0.5 || rules.penetration > 0.9) {
    throw new RangeError('Penetration must be between 0.5 and 0.9')
  }
  return Object.freeze(rules)
}
