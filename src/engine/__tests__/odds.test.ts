import { describe, expect, it } from 'vitest'
import { dealRound } from '../game'
import { evaluateActions, evaluateStandingHand, getVisibleRemainingCounts } from '../odds'
import type { ActionOdds, OddsInput } from '../odds'
import { createRules } from '../rules'
import { createShoe, discardTable, drawCard } from '../shoe'
import { RANKS } from '../types'
import type { Rank, Rules } from '../types'
import { betGame, cards } from './fixtures'

const ENHC = { holeCardRule: 'european_no_hole_card' } as const
function small(player: [Rank, Rank], up: Rank, counts: Partial<Record<Rank, number>>, overrides: Partial<Rules> = {}): OddsInput {
  return { hand: { cards: cards(...player), decisions: 0, status: 'playing', fromSplit: false, splitAces: false },
    dealerUpcard: cards(up)[0]!, rules: createRules({ deckCount: 1, ...overrides }),
    remaining: { counts: { ...Object.fromEntries(RANKS.map(r => [r, 0])), ...counts } as Record<Rank, number> } }
}
function normalized(result: ActionOdds) {
  expect(result.winProb + result.pushProb + result.loseProb).toBeCloseTo(1, 12)
  expect(result.bustProb).toBeLessThanOrEqual(result.loseProb + 1e-12)
}

describe('public-only odds', () => {
  it('cannot read private counts, remaining order, or hole card, even via a getter', () => {
    const original = dealRound(betGame(['8', '10', '8', '6'], { deckCount: 6, surrender: 'late' }))
    const shoe = original.shoe
    if (shoe.kind !== 'finite') throw new Error('Expected finite shoe')
    const expected = evaluateActions(original)
    expect(expected).toHaveLength(5)
    const changed = { ...shoe, holeCard: cards('Q')[0]!, counts: { ...shoe.counts, '6': shoe.counts['6'] + 1, Q: shoe.counts.Q - 1 } }
    expect(evaluateActions({ ...original, shoe: changed })).toEqual(expected)
    const guarded = new Proxy(shoe, { get(target, prop, receiver) {
      if (['counts', 'holeCard', 'remaining'].includes(String(prop))) throw new Error(`Read private field: ${String(prop)}`)
      return Reflect.get(target, prop, receiver)
    } })
    expect(evaluateActions({ ...original, shoe: guarded })).toEqual(expected)
    expected.forEach(normalized)
  })

  it('counts public table cards and discards but leaves the face-down card in the unseen pool', () => {
    const rules = createRules({ deckCount: 1 })
    const first = drawCard(createShoe(rules, () => 0.9999))
    const prior = discardTable(first.shoe)
    const next = drawCard(prior, 'visible')
    const hidden = drawCard(next.shoe, 'hole')
    const stats = getVisibleRemainingCounts(hidden.shoe, rules)
    expect(stats).toMatchObject({ cardsRemaining: 50, decksRemaining: 50 / 52,
      penetrationPercent: 100 * (2 / 52), runningCount: -2, trueCount: -2 / (50 / 52) })
    expect(stats.counts).toMatchObject({ A: 3, K: 3, Q: 4 })
    expect(stats.rankProbabilities.Q).toBe(4 / 50)
    expect(stats.tenValueProbability).toBe(15 / 50)
  })

  it('returns the same replacement probabilities regardless of public exposures in unlimited mode', () => {
    const rules = createRules({ deckCount: 'unlimited' })
    const shoe = createShoe(rules)
    const stats = getVisibleRemainingCounts(drawCard(shoe, 'visible', () => 0).shoe, rules)
    expect(stats).toEqual(getVisibleRemainingCounts(shoe, rules))
    expect(stats).toMatchObject({ counts: null, tenValueProbability: 4 / 13, cardsRemaining: Infinity, decksRemaining: Infinity })
    expect(Object.values(stats.rankProbabilities)).toEqual(Array(13).fill(1 / 13))
  })
})

describe('action odds', () => {
  it('matches hand-enumerated finite ENHC stand, hit and double odds', () => {
    const input = small(['10', '6'], '10', { '7': 1, A: 1, '5': 1 }, ENHC)
    const found = Object.fromEntries(evaluateActions(input).map(x => [x.action, x]))
    expect(found.stand!.ev).toBeCloseTo(-1 / 3, 12)
    expect(found.stand!.loseProb).toBeCloseTo(2 / 3, 12)
    expect(found.stand!.method).toBe('exact')
    expect(found.double!.winProb).toBeCloseTo(1 / 3, 12)
    expect(found.double!.pushProb).toBeCloseTo(1 / 6, 12)
    expect(found.double!.loseProb).toBeCloseTo(1 / 2, 12)
    expect(found.double!.ev).toBeCloseTo(-1 / 3, 12)
    expect(found.double!.bustProb).toBeCloseTo(1 / 3, 12)
    Object.values(found).forEach(normalized)
  })

  it('conditions both future draw and dealer natural on a clear American peek', () => {
    // Dealer 10 + 7 is forced after a clear peek, leaving only the ace for the player.
    const input = small(['10', '9'], '10', { A: 1, '7': 1 })
    const cleared = evaluateActions({ ...input, peekCleared: true })
    expect(cleared.find(x => x.action === 'stand')).toMatchObject({ ev: 1, winProb: 1 })
    expect(cleared.find(x => x.action === 'double')).toMatchObject({ ev: 2, bustProb: 0, winProb: 1 })
    const enhc = evaluateActions({ ...input, rules: createRules(ENHC), peekCleared: true })
    expect(enhc.find(x => x.action === 'stand')).toMatchObject({ ev: 0, loseProb: 0.5 })
    expect(enhc.find(x => x.action === 'double')).toMatchObject({ ev: 0, bustProb: 0.5, loseProb: 0.5 })
  })

  it('uses exact H17 vs S17 after the same dealer second-card distribution', () => {
    const input = small(['10', '8'], '6', { A: 1, '2': 1 }, ENHC)
    expect(evaluateStandingHand(input).winProb).toBe(0.5)
    expect(evaluateStandingHand({ ...input, rules: createRules({ ...ENHC, dealerSoft17: 'H17' }) }).loseProb).toBe(1)
  })

  it.each([1.5, 1.2, 1] as const)('prices a natural at payout %s without requiring dealer draws', blackjackPayout => {
    const input = small(['A', 'K'], '10', { A: 1, '2': 1 }, { ...ENHC, blackjackPayout })
    expect(evaluateStandingHand(input)).toMatchObject({ ev: 0.5 * blackjackPayout, pushProb: 0.5, winProb: 0.5 })
  })

  it('models conditional ENHC surrender and guaranteed early surrender separately', () => {
    const late = small(['10', '6'], 'A', { '10': 1, '7': 1 }, { ...ENHC, surrender: 'late' })
    expect(evaluateActions(late).find(x => x.action === 'surrender')).toMatchObject({ ev: -0.75, loseProb: 1 })
    const early: OddsInput = { ...late, rules: createRules({ surrender: 'early', ...ENHC }), surrenderWindow: 'early' }
    expect(evaluateActions(early).find(x => x.action === 'surrender')).toMatchObject({ ev: -0.5, loseProb: 1 })
  })

  it('classifies exact split results by aggregate payoff against a common dealer result', () => {
    const input = small(['A', 'A'], '10', { '8': 3, '9': 1 }, { ...ENHC, maxSplits: 1 })
    const split = evaluateActions(input).find(x => x.action === 'split')!
    // Dealer 19 pushes both player 19s if its second card is the only 9. Otherwise both hands win.
    expect(split).toMatchObject({ ev: 1.5, winProb: 0.75, loseProb: 0, pushProb: 0.25, bustProb: 0, method: 'exact' })
    normalized(split)
  })

  it('labels modeled finite results and allows a separately budgeted exact search', () => {
    const state = dealRound(betGame(['A', '10', 'A', '7'], { deckCount: 6, doubleAfterSplit: false }))
    const fast = evaluateActions(state).find(x => x.action === 'split')!
    const exact = evaluateActions(state, { finiteMode: 'exact' }).find(x => x.action === 'split')!
    expect(fast.method).toBe('composition_model')
    expect(exact.method).toBe('exact')
    expect(Math.abs(fast.ev - exact.ev)).toBeLessThan(0.02)
    expect(() => evaluateActions(state, { finiteMode: 'exact', maxExactStates: 1 })).toThrow('state budget')
    normalized(fast)
    normalized(exact)
  })
})
