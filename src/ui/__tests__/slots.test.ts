import { describe, expect, it } from 'vitest'
import { betGame, cards } from '../../engine/__tests__/fixtures'
import { dealRound, createRules } from '../../engine'
import { cardSlots, feltArcText, handLabel, nextHiddenSlot, outcomeLabel } from '../slots'

describe('card slots', () => {
  it('orders the initial deal round-robin and includes the hole card placeholder', () => {
    const state = dealRound(betGame(['5', '9', '6', '7', '2'], { holeCardRule: 'american_peek' }))
    expect(cardSlots(state).map(s => s.key)).toEqual(['p0.0.0', 'd0', 'p0.0.1', 'd1'])
  })
  it('has no hole slot under European no-hole-card rules', () => {
    const state = dealRound(betGame(['5', '9', '6', '7'], { holeCardRule: 'european_no_hole_card' }))
    expect(cardSlots(state).map(s => s.key)).toEqual(['p0.0.0', 'd0', 'p0.0.1'])
  })
  it('reveals one hidden slot at a time', () => {
    const state = dealRound(betGame(['5', '9', '6', '7', '2']))
    const seen = new Set<string>()
    const order: string[] = []
    for (let k = nextHiddenSlot(state, seen); k; k = nextHiddenSlot(state, seen)) { order.push(k); seen.add(k) }
    expect(order).toHaveLength(4)
    expect(nextHiddenSlot(state, seen)).toBeNull()
  })
})

describe('labels', () => {
  it('labels soft, hard, blackjack and bust hands', () => {
    expect(handLabel(cards('A', '6'))).toBe('Soft 17')
    expect(handLabel(cards('10', '8'))).toBe('18')
    expect(handLabel(cards('A', 'K'))).toBe('Blackjack')
    expect(handLabel(cards('A', 'K'), true)).toBe('21')
    expect(handLabel(cards('10', '8', '9'))).toBe('Bust 27')
    expect(handLabel([])).toBeNull()
  })
  it('maps outcomes to badges', () => {
    expect(outcomeLabel('loss', 'bust').text).toBe('Bust')
    expect(outcomeLabel('loss', 'stood').text).toBe('Lose')
    expect(outcomeLabel('blackjack', 'stood').tone).toBe('good')
  })
  it('reflects rules in the felt text', () => {
    expect(feltArcText(createRules()).line1).toBe('BLACKJACK PAYS 3 TO 2 — DEALER STANDS ON ALL 17s')
    expect(feltArcText(createRules({ dealerSoft17: 'H17', blackjackPayout: 1.2 })).line1).toContain('6 TO 5 — DEALER HITS SOFT 17')
  })
})
