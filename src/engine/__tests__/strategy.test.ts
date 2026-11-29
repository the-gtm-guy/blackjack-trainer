import { describe, expect, it } from 'vitest'
import { createGame, dealRound } from '../game'
import { createRules } from '../rules'
import { evaluateDecision, getTableEdge } from '../strategy'
import type { Rank, Rules } from '../types'
import { betGame } from './fixtures'

const evaluate = (a: Rank, b: Rank, up: Rank, rules: Partial<Rules> = {}) => {
  // A non-natural hole is supplied to the game; the solver may not read it.
  return evaluateDecision(dealRound(betGame([a, up, b, '7'], { deckCount: 6, ...rules })))
}

describe('composition-aware strategy', () => {
  it.each([
    ['10', '6', '10', { surrender: 'late' }, 'surrender'],
    ['10', '6', '10', {}, 'hit'],
    ['7', '5', '4', {}, 'stand'],
    ['10', '2', '2', {}, 'hit'],
    ['A', '7', '9', {}, 'hit'],
    ['A', '7', '6', {}, 'double'],
    ['A', '7', '6', { doubleRule: '10-11' }, 'stand'],
    ['8', '8', '10', {}, 'split'],
    ['10', 'K', '6', {}, 'stand'],
  ] as const)('recommends the benchmark move for %s + %s vs %s with %o', (a, b, up, rules, expected) => {
    const result = evaluate(a, b, up, rules)
    expect(result.bestAction).toBe(expected)
    const evs = result.actionEvaluations.map(x => x.ev)
    expect(evs).toEqual([...evs].sort((a, b) => b - a))
  })

  it('distinguishes equal totals when removing different ranks changes the best move', () => {
    const sevenFive = evaluate('7', '5', '4')
    const tenTwo = evaluate('10', '2', '4')
    expect(sevenFive.bestAction).toBe('stand')
    expect(tenTwo.bestAction).toBe('hit')
    expect(tenTwo.actionEvaluations[0]?.method).toBe('exact')
    expect(tenTwo.evLossFor('stand')).toBeGreaterThan(0)
  })

  it('compares early surrender to declining the offer and discloses the move only in later hints', () => {
    const result = evaluate('10', '6', 'A', { surrender: 'early' })
    expect(result.bestAction).toBe('surrender')
    expect(result.actionEvaluations.map(x => x.action)).toEqual(['surrender', 'decline'])
    expect(result.evLossFor('surrender')).toBe(0)
    expect(result.evLossFor('decline')).toBeGreaterThan(0)
    expect(result.evLossFor('split')).toBeNull()
    expect(result.coachHint.nudge.text).not.toMatch(/surrender|decline/i)
    expect(result.coachHint.mathBreakdown.topMoves).toEqual(result.actionEvaluations)
    expect(result.coachHint.reveal.action).toBe('surrender')
  })

  it('returns no recommendation when no player decision is available', () => {
    const empty = evaluateDecision(createGame([1000]))
    expect(empty).toMatchObject({ bestAction: null, actionEvaluations: [] })
    expect(empty.evLossFor('hit')).toBeNull()
  })
})

describe('baseline table edge', () => {
  it('matches the major 6:5 and H17 deltas', () => {
    const base = getTableEdge(createRules())
    const sixToFive = getTableEdge(createRules({ blackjackPayout: 1.2 }))
    expect(Math.abs(sixToFive.houseEdge - base.houseEdge - 0.0139)).toBeLessThan(0.0004)
    expect(getTableEdge(createRules({ dealerSoft17: 'H17' })).houseEdge - base.houseEdge).toBeCloseTo(0.0022, 12)
    expect(sixToFive.playerRtp + sixToFive.houseEdge).toBe(1)
    expect(base.method).toBe('calibrated_estimate')
  })

  it('reflects deck size, double restrictions, DAS, resplitting, surrender and ENHC', () => {
    const edge = (rules: Partial<Rules>) => getTableEdge(createRules(rules)).houseEdge
    expect(edge({ deckCount: 1 })).toBeLessThan(edge({}))
    expect(edge({ deckCount: 'unlimited' })).toBeGreaterThan(edge({ deckCount: 8 }))
    expect(edge({ doubleRule: '10-11' })).toBeGreaterThan(edge({ doubleRule: '9-11' }))
    expect(edge({ doubleAfterSplit: false })).toBeGreaterThan(edge({}))
    expect(edge({ resplitAces: true })).toBeLessThan(edge({}))
    expect(edge({ hitSplitAces: true })).toBeLessThan(edge({}))
    expect(edge({ surrender: 'early' })).toBeLessThan(edge({ surrender: 'late' }))
    expect(edge({ holeCardRule: 'european_no_hole_card' })).toBeGreaterThan(edge({}))
    expect(edge({ penetration: 0.55 })).toBe(edge({}))
  })
})
