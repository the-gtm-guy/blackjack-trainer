import { describe, expect, it } from 'vitest'
import { evaluateHand, legalActions } from '../hand'
import { createRules } from '../rules'
import type { Hand, Rank } from '../types'
import { cards } from './fixtures'

const hand = (ranks: Rank[], overrides: Partial<Hand> = {}): Hand => ({ cards: cards(...ranks),
  status: 'playing', fromSplit: false, splitAces: false, decisions: 0, ...overrides })

describe('hand evaluation and actions', () => {
  it.each([
    { ranks: ['A', '6'], total: 17, hardTotal: 7, soft: true, bust: false },
    { ranks: ['A', 'A', '5'], total: 17, hardTotal: 7, soft: true, bust: false },
    { ranks: ['A', 'A', '9', 'K'], total: 21, hardTotal: 21, soft: false, bust: false },
    { ranks: ['A', 'A', '9', 'K', '2'], total: 23, hardTotal: 23, soft: false, bust: true },
    { ranks: ['A', 'A', 'A'], total: 13, hardTotal: 3, soft: true, bust: false },
  ] as const)('scores $ranks', ({ ranks, ...score }) => expect(evaluateHand(cards(...ranks))).toMatchObject(score))

  it('distinguishes naturals, split 21 and ordinary multi-card 21', () => {
    expect(evaluateHand(cards('A', 'K')).natural).toBe(true)
    expect(evaluateHand(cards('A', 'K'), true).natural).toBe(false)
    expect(evaluateHand(cards('A', '3', '7')).natural).toBe(false)
    expect(evaluateHand(cards('J', 'K')).pair).toBe(true)
    expect(evaluateHand(cards('A', '10')).pair).toBe(false)
  })

  it('indexes double ranges, DAS, and wager funding independently', () => {
    expect(legalActions(hand(['4', '5']), createRules({ doubleRule: '9-11' }), 0)).toContain('double')
    expect(legalActions(hand(['4', '5']), createRules({ doubleRule: '10-11' }), 0)).not.toContain('double')
    expect(legalActions(hand(['5', '5']), createRules({ doubleRule: '10-11' }), 0)).toContain('double')
    expect(legalActions(hand(['5', '6']), createRules({ doubleRule: '10-11' }), 0)).toContain('double')
    expect(legalActions(hand(['6', '6']), createRules({ doubleRule: '9-11' }), 0)).not.toContain('double')
    expect(legalActions(hand(['A', '7']), createRules(), 0)).toContain('double')
    expect(legalActions(hand(['6', '5'], { fromSplit: true }), createRules({ doubleAfterSplit: false }), 1)).not.toContain('double')
    expect(legalActions(hand(['6', '5'], { fromSplit: true }), createRules(), 1)).toContain('double')
    expect(legalActions(hand(['8', '8']), createRules(), 0, { canMatchWager: false })).toEqual(['hit', 'stand'])
  })

  it('enforces split caps and split-ace variants', () => {
    expect(legalActions(hand(['8', '8']), createRules({ maxSplits: 1 }), 1)).not.toContain('split')
    expect(legalActions(hand(['8', '8']), createRules({ maxSplits: 4 }), 3)).toContain('split')
    const aces = hand(['A', 'A'], { fromSplit: true, splitAces: true })
    expect(legalActions(aces, createRules(), 1)).toEqual(['stand'])
    expect(legalActions(aces, createRules({ resplitAces: true }), 1)).toEqual(['stand', 'split'])
    expect(legalActions(aces, createRules({ hitSplitAces: true }), 1)).toEqual(['hit', 'stand', 'double'])
    expect(legalActions(aces, createRules({ resplitAces: true, maxSplits: 1 }), 1)).toEqual(['stand'])
  })

  it('excludes actions for finished hands and only allows surrender at the appropriate first decision', () => {
    const late = createRules({ surrender: 'late' })
    expect(legalActions(hand(['10', '6']), late, 0)).toEqual(['hit', 'stand', 'double', 'surrender'])
    expect(legalActions(hand(['10', '6']), late, 0, { surrenderWindow: 'closed' })).not.toContain('surrender')
    expect(legalActions(hand(['10', '6'], { fromSplit: true }), late, 1)).not.toContain('surrender')
    expect(legalActions(hand(['3', '4', '3'], { decisions: 1 }), late, 0)).toEqual(['hit', 'stand'])
    expect(legalActions(hand(['A', 'K']), late, 0)).toEqual([])
    expect(legalActions(hand(['10', '6'], { status: 'stood' }), late, 0)).toEqual([])
    expect(legalActions(hand(['10', 'K', '8']), late, 0)).toEqual([])
  })
})
