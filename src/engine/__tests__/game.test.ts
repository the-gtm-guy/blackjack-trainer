import { describe, expect, it } from 'vitest'
import { createGame, currentLegalActions, dealRound, dealerShouldHit, declineEarlySurrender,
  nextRound, placeBet, playAction, playDealer } from '../game'
import { createRules } from '../rules'
import { discardTable, drawCard } from '../shoe'
import type { FiniteShoe } from '../shoe'
import { betGame, cards, rigGame } from './fixtures'

const ENHC = { holeCardRule: 'european_no_hole_card' } as const

describe('round flow', () => {
  it('deals to six seats in order and keeps the American hole card off the public table', () => {
    const initial = rigGame(['2', '3', '4', '5', '6', '7', 'A', '9', '8', '7', '6', '5', '4', '6'], {}, Array(6).fill(1000))
    const betting = initial.seats.reduce((state, _, seat) => placeBet(state, seat, 100), initial)
    const round = dealRound(betting)
    expect(round.seats.map(seat => seat.hands[0]?.cards.map(c => c.rank))).toEqual([
      ['2', '9'], ['3', '8'], ['4', '7'], ['5', '6'], ['6', '5'], ['7', '4'],
    ])
    expect(round.dealer.map(c => c.rank)).toEqual(['A'])
    expect(round.shoe.visible).toHaveLength(13)
    expect(round.shoe.holeCard?.rank).toBe('6')
    expect(round.peek).toBe('clear')
    expect(round.turn).toEqual({ seat: 0, hand: 0 })
    let completed = round
    for (let seat = 0; seat < 6; seat++) {
      expect(completed.turn?.seat).toBe(seat)
      completed = playAction(completed, 'stand')
    }
    expect(completed.phase).toBe('dealer_turn')
    expect(playDealer(completed).seats.every(seat => seat.hands[0]?.settlement?.outcome === 'loss')).toBe(true)
    expect(initial.seats.every(seat => seat.balanceTicks === 10000)).toBe(true)
    expect(round.seats.every(seat => seat.hands[0]?.status === 'playing')).toBe(true)
  })

  it('reserves, replaces and cancels wagers and skips empty seats', () => {
    const initial = rigGame(['10', '8', '7', '9'], {}, [1000, 1200, 1000])
    expect(() => dealRound(initial)).toThrow('At least one bet')
    expect(() => placeBet(initial, 1, 1201)).toThrow('Insufficient')
    expect(() => placeBet(initial, 1, 1.5)).toThrow('whole minor units')
    expect(() => createGame([])).toThrow('Seat count')
    expect(() => createGame(Array(7).fill(1))).toThrow('Seat count')
    let betting = placeBet(initial, 0, 100)
    betting = placeBet(betting, 0, 0)
    betting = placeBet(placeBet(betting, 1, 300), 1, 100)
    expect(betting.seats.map(seat => seat.balanceTicks)).toEqual([10000, 11000, 10000])
    const round = dealRound(betting)
    expect(round.turn?.seat).toBe(1)
    expect(round.seats.map(seat => seat.hands.length)).toEqual([0, 1, 0])
    expect(() => placeBet(round, 2, 100)).toThrow('Expected betting')
    const result = playDealer(playAction(round, 'stand'))
    expect(result.seats[1]?.hands[0]?.settlement).toEqual({ outcome: 'push', returnedTicks: 1000, netTicks: 0 })
    const next = nextRound(result)
    expect(next.phase).toBe('betting')
    expect(next.seats[1]).toEqual({ balanceTicks: 12000, betTicks: 0, hands: [], splitsUsed: 0 })
    expect(next.shoe.discard).toHaveLength(4)
    expect(next.shoe.visible).toHaveLength(0)
  })

  it('rejects unfunded split and double without changing the input round', () => {
    const round = dealRound(betGame(['8', '5', '8', 'Q'], {}, 100, 100))
    expect(currentLegalActions(round)).toEqual(['hit', 'stand'])
    expect(() => playAction(round, 'split')).toThrow('Illegal action')
    expect(() => playAction(round, 'double')).toThrow('Illegal action')
    expect(round.seats[0]?.balanceTicks).toBe(0)
    expect(round.seats[0]?.hands[0]?.cards).toHaveLength(2)
  })

  it('deals the second split hand only once it is active and debits a double exactly once', () => {
    const round = dealRound(betGame(['8', '10', '8', '8', '3', '9', '2']))
    const split = playAction(round, 'split')
    expect(split.seats[0]?.hands.map(hand => hand.cards.map(card => card.rank))).toEqual([['8', '3'], ['8']])
    const doubled = playAction(split, 'double')
    expect(doubled.turn).toEqual({ seat: 0, hand: 1 })
    expect(doubled.seats[0]?.hands.map(hand => hand.cards.map(card => card.rank))).toEqual([['8', '3', '9'], ['8', '2']])
    expect(doubled.seats[0]?.balanceTicks).toBe(7000)
    const result = playDealer(playAction(doubled, 'stand'))
    expect(result.seats[0]?.hands.map(hand => [hand.wagerTicks, hand.settlement?.outcome])).toEqual([[2000, 'win'], [1000, 'loss']])
    expect(result.seats[0]?.balanceTicks).toBe(11000)
    expect(round.seats[0]?.hands).toHaveLength(1)
  })

  it('auto-stands one-card-only split aces and pays split 21 as an ordinary win', () => {
    const round = dealRound(betGame(['A', '10', 'A', '7', 'K', '9']))
    const split = playAction(round, 'split')
    expect(split.phase).toBe('dealer_turn')
    const result = playDealer(split)
    expect(result.seats[0]?.hands.map(hand => hand.settlement)).toEqual([
      { outcome: 'win', returnedTicks: 2000, netTicks: 1000 }, { outcome: 'win', returnedTicks: 2000, netTicks: 1000 },
    ])
  })

  it('offers a resplit of restricted aces and tracks the cap across sibling hands', () => {
    const round = dealRound(betGame(['A', '10', 'A', '7', 'A', 'K', '9', 'A'], { resplitAces: true, maxSplits: 2 }))
    const split = playAction(round, 'split')
    expect(currentLegalActions(split)).toEqual(['stand', 'split'])
    const resplit = playAction(split, 'split')
    expect(resplit.seats[0]?.hands.map(hand => hand.cards.map(c => c.rank))).toEqual([['A', 'K'], ['A', '9'], ['A', 'A']])
    expect(resplit.seats[0]?.splitsUsed).toBe(2)
    expect(resplit.phase).toBe('dealer_turn')
  })

  it('allows a hit on split aces when enabled', () => {
    const round = dealRound(betGame(['A', '10', 'A', '7', '3', '7', '5'], { hitSplitAces: true }))
    const split = playAction(round, 'split')
    expect(currentLegalActions(split)).toContain('hit')
    const hit = playAction(split, 'hit')
    expect(hit.seats[0]?.hands[0]?.cards.map(c => c.rank)).toEqual(['A', '3', '7'])
    expect(hit.turn).toEqual({ seat: 0, hand: 1 })
  })

  it('voids and refunds an exhausted round, then resets the shoe between rounds', () => {
    const rigged = rigGame(['9', '5', '7', '6'], { penetration: 0.9 })
    if (rigged.shoe.kind !== 'finite') throw new Error('Expected finite shoe')
    let shoe: FiniteShoe = { ...rigged.shoe, remaining: [...rigged.shoe.remaining.slice(-4), ...rigged.shoe.remaining.slice(0, -4)] }
    for (let i = 0; i < 48; i++) {
      const drawn = drawCard(shoe).shoe
      if (drawn.kind !== 'finite') throw new Error('Expected finite shoe')
      shoe = drawn
    }
    const round = dealRound(placeBet({ ...rigged, shoe: discardTable(shoe) }, 0, 100))
    const result = playAction(round, 'hit')
    expect(result).toMatchObject({ phase: 'settled', voidReason: 'shoe_exhausted' })
    expect(result.seats[0]?.balanceTicks).toBe(10000)
    expect(result.seats[0]?.hands[0]?.settlement).toEqual({ outcome: 'void', returnedTicks: 1000, netTicks: 0 })
    expect(nextRound(result, () => 0.2).shoe.remaining).toHaveLength(52)
  })
})

describe('dealer and settlement variants', () => {
  it.each([['S17', 'win', 2], ['H17', 'loss', 3]] as const)('%s produces %s against 18', (dealerSoft17, outcome, count) => {
    const state = dealRound(betGame(['10', 'A', '8', '6', '2'], { dealerSoft17 }))
    const result = playDealer(playAction(state, 'stand'))
    expect(result.dealer).toHaveLength(count)
    expect(result.seats[0]?.hands[0]?.settlement?.outcome).toBe(outcome)
    expect(result.shoe.holeCard).toBeNull()
    expect(dealerShouldHit(cards('10', '7'), createRules({ dealerSoft17 }))).toBe(false)
  })

  it.each([[1.5, 2525, 1515], [1.2, 2222, 1212], [1, 2020, 1010]] as const)(
    'pays a natural at %s exactly, even on an odd minor-unit stake', (blackjackPayout, returnedTicks, netTicks) => {
      const result = playDealer(dealRound(betGame(['A', '9', 'K', '7'], { blackjackPayout }, 101)))
      expect(result.seats[0]?.hands[0]?.settlement).toEqual({ outcome: 'blackjack', returnedTicks, netTicks })
      expect(result.seats[0]?.balanceTicks).toBe(10000 + netTicks)
    })

  it('American peek reveals a dealer natural immediately and prevents doubles or late surrender', () => {
    const state = dealRound(betGame(['5', 'A', '6', 'K'], { surrender: 'late' }))
    expect(state).toMatchObject({ phase: 'settled', peek: 'blackjack', turn: null })
    expect(state.dealer.map(card => card.rank)).toEqual(['A', 'K'])
    expect(state.shoe.holeCard).toBeNull()
    expect(currentLegalActions(state)).toEqual([])
    expect(state.seats[0]?.hands[0]?.settlement).toEqual({ outcome: 'loss', returnedTicks: 0, netTicks: -1000 })
  })

  it.each([{}, ENHC])('pushes when both player and dealer have naturals (%o)', rules => {
    const round = dealRound(betGame(['A', 'K', 'J', 'A'], rules))
    const result = round.phase === 'settled' ? round : playDealer(round)
    expect(result.seats[0]?.hands[0]?.settlement?.outcome).toBe('push')
  })

  it('ENHC does not draw a hole card during the deal and takes a full doubled wager on dealer blackjack', () => {
    const round = dealRound(betGame(['5', 'A', '6', '10', 'K'], ENHC))
    expect(round.shoe.holeCard).toBeNull()
    expect(round.shoe.remaining).toHaveLength(49)
    expect(round.peek).toBe('not_applicable')
    const doubled = playAction(round, 'double')
    expect(doubled.seats[0]?.hands[0]?.cards.at(-1)?.rank).toBe('10')
    const result = playDealer(doubled)
    expect(result.dealer.map(card => card.rank)).toEqual(['A', 'K'])
    expect(result.seats[0]?.hands[0]?.settlement).toEqual({ outcome: 'loss', returnedTicks: 0, netTicks: -2000 })
  })

  it('ENHC takes all split stakes, including a double after the split', () => {
    const round = dealRound(betGame(['8', 'A', '8', '3', 'K', '2', 'Q'], ENHC))
    const doubled = playAction(playAction(round, 'split'), 'double')
    const result = playDealer(playAction(doubled, 'stand'))
    expect(result.seats[0]?.hands.map(h => h.settlement?.netTicks)).toEqual([-2000, -1000])
  })

  it('offers early surrender before American peek, with the other seat free to decline', () => {
    const betting = rigGame(['9', '8', 'A', '7', '6', 'K'], { surrender: 'early' }, [1000, 1000])
    const state = dealRound(placeBet(placeBet(betting, 0, 101), 1, 100))
    expect(state).toMatchObject({ phase: 'early_surrender', peek: 'pending' })
    expect(currentLegalActions(state)).toEqual(['surrender'])
    const offered = playAction(state, 'surrender')
    expect(offered.turn?.seat).toBe(1)
    const result = declineEarlySurrender(offered)
    expect(result.phase).toBe('settled')
    expect(result.seats[0]?.hands[0]?.settlement).toEqual({ outcome: 'surrender', returnedTicks: 505, netTicks: -505 })
    expect(result.seats[1]?.hands[0]?.settlement?.outcome).toBe('loss')
  })

  it('honors American late surrender after a clear peek and makes ENHC late surrender conditional', () => {
    const american = dealRound(betGame(['10', 'A', '6', '7'], { surrender: 'late' }))
    expect(american.peek).toBe('clear')
    expect(playDealer(playAction(american, 'surrender')).seats[0]?.hands[0]?.settlement?.outcome).toBe('surrender')
    for (const [second, outcome] of [['K', 'loss'], ['7', 'surrender']] as const) {
      const state = dealRound(betGame(['10', 'A', '6', second], { ...ENHC, surrender: 'late' }))
      const result = playDealer(playAction(state, 'surrender'))
      expect(result.seats[0]?.hands[0]?.settlement?.outcome).toBe(outcome)
    }
  })

  it('does not draw an unnecessary ENHC second card when all players bust', () => {
    const round = dealRound(betGame(['10', 'A', '6', 'K'], ENHC))
    const result = playDealer(playAction(round, 'hit'))
    expect(result.dealer.map(card => card.rank)).toEqual(['A'])
    expect(result.seats[0]?.hands[0]?.status).toBe('bust')
    expect(result.seats[0]?.hands[0]?.settlement?.outcome).toBe('loss')
  })
})
