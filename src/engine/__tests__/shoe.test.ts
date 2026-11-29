import { describe, expect, it } from 'vitest'
import { createRules, DEFAULT_RULES } from '../rules'
import { createShoe, discardTable, drawCard, prepareNextShoe, revealHoleCard, ShoeExhaustedError } from '../shoe'
import { RANKS } from '../types'
import type { DeckCount } from '../types'

const random = () => 0.75

describe('rules and shoe', () => {
  it('defaults to 6-deck, 3:2, S17, DAS and validates penetration', () => {
    expect(DEFAULT_RULES).toMatchObject({ deckCount: 6, blackjackPayout: 1.5, dealerSoft17: 'S17', doubleAfterSplit: true })
    for (const penetration of [0.5, 0.9]) expect(createRules({ penetration }).penetration).toBe(penetration)
    for (const penetration of [0.49, 0.91, NaN, Infinity]) expect(() => createRules({ penetration })).toThrow(RangeError)
  })

  it.each([1, 2, 3, 4, 6, 8] as const)('represents all ranks and suits across %i decks', (deckCount: DeckCount) => {
    const shoe = createShoe(createRules({ deckCount }), random)
    if (shoe.kind !== 'finite') throw new Error('Expected finite shoe')
    expect(shoe.remaining).toHaveLength(Number(deckCount) * 52)
    expect(Object.keys(shoe.counts)).toHaveLength(13)
    expect(RANKS.every(rank => shoe.counts[rank] === 4 * Number(deckCount))).toBe(true)
    const cardKinds = new Map<string, number>()
    for (const card of shoe.remaining) {
      const key = `${card.rank}:${card.suit}`
      cardKinds.set(key, (cardKinds.get(key) ?? 0) + 1)
    }
    expect(cardKinds.size).toBe(52)
    expect([...cardKinds.values()].every(quantity => quantity === deckCount)).toBe(true)
  })

  it('shuffles deterministically with injected Fisher–Yates inputs', () => {
    const rules = createRules({ deckCount: 1 })
    let calls = 0
    const shoe = createShoe(rules, () => { calls++; return 0 })
    expect(calls).toBe(51)
    expect(drawCard(shoe).card).toEqual({ rank: '2', suit: 'clubs' })
    expect(drawCard(createShoe(rules, () => 0.99999)).card).toEqual({ rank: 'A', suit: 'spades' })
  })

  it('subtracts visible and hidden draws, reveals without subtracting twice, and retains discards', () => {
    const rules = createRules({ deckCount: 1 })
    const initial = createShoe(rules, random)
    const up = drawCard(initial)
    const down = drawCard(up.shoe, 'hole')
    expect(down.shoe.visible).toEqual([up.card])
    expect(down.shoe.holeCard).toEqual(down.card)
    expect(down.shoe.counts?.[down.card.rank]).toBe(4 - Number(up.card.rank === down.card.rank) - 1)
    expect(initial.counts?.[down.card.rank]).toBe(4)
    expect(() => drawCard(down.shoe, 'hole')).toThrow('already has a hole card')
    const revealed = revealHoleCard(down.shoe)
    expect(revealed.visible).toEqual([up.card, down.card])
    expect(revealed).toMatchObject({ holeCard: null, counts: down.shoe.counts })
    expect(discardTable(down.shoe)).toMatchObject({ discard: [up.card, down.card], visible: [], holeCard: null })
    expect(prepareNextShoe(revealed, rules, random)).toMatchObject({ discard: [up.card, down.card], counts: revealed.counts })
  })

  it('marks the cut card on the threshold but keeps drawing until round cleanup', () => {
    const rules = createRules({ deckCount: 1, penetration: 0.5 })
    let shoe = createShoe(rules, random)
    for (let i = 0; i < 25; i++) shoe = drawCard(shoe).shoe
    expect(shoe.reshufflePending).toBe(false)
    shoe = drawCard(shoe, 'hole').shoe
    expect(shoe.reshufflePending).toBe(true)
    shoe = drawCard(shoe).shoe
    expect(shoe.remaining).toHaveLength(25)
    const fresh = prepareNextShoe(shoe, rules, random)
    expect(fresh.remaining).toHaveLength(52)
    expect(fresh).toMatchObject({ discard: [], visible: [], holeCard: null, reshufflePending: false })
    for (let i = 0; i < 25; i++) shoe = drawCard(shoe).shoe
    expect(Object.values(shoe.counts!)).toEqual(Array(13).fill(0))
    expect(() => drawCard(shoe)).toThrow(ShoeExhaustedError)
  })

  it('draws uniformly from 52 slots with replacement (16 ten-value cards)', () => {
    const rules = createRules({ deckCount: 'unlimited', penetration: 0.5 })
    let shoe = createShoe(rules, () => { throw new Error('No shuffle in unlimited mode') })
    const ranks = Array.from({ length: 52 }, (_, i) => {
      const draw = drawCard(shoe, 'visible', () => (i + 0.5) / 52)
      shoe = draw.shoe
      return draw.card.rank
    })
    for (const rank of RANKS) expect(ranks.filter(r => r === rank)).toHaveLength(4)
    expect(ranks.filter(r => ['10', 'J', 'Q', 'K'].includes(r))).toHaveLength(16)
    expect(drawCard(shoe, 'visible', () => 0).card).toEqual(drawCard(shoe, 'visible', () => 0).card)
    expect(shoe).toMatchObject({ counts: null, remaining: null, reshufflePending: false })
    expect(prepareNextShoe(shoe, rules, random)).toMatchObject({ visible: [], discard: [] })
  })
})
