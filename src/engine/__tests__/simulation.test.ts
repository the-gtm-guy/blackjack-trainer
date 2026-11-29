import { expect, it } from 'vitest'
import { createGame, currentLegalActions, dealRound, declineEarlySurrender,
  nextRound, placeBet, playAction, playDealer } from '../game'
import type { GameState } from '../game'
import { RANKS } from '../types'
import type { Rules } from '../types'

const tables: [string, Partial<Rules>][] = [
  ['6-deck defaults', {}],
  ['single-deck H17, high penetration', { deckCount: 1, dealerSoft17: 'H17', penetration: 0.9 }],
  ['ENHC with late surrender', { deckCount: 2, holeCardRule: 'european_no_hole_card', surrender: 'late' }],
  ['unlimited with early surrender', { deckCount: 'unlimited', surrender: 'early', blackjackPayout: 1.2 }],
]

function checkCardAccounting(state: GameState) {
  const shoe = state.shoe
  if (shoe.kind === 'unlimited') return
  const all = [...shoe.remaining, ...shoe.discard, ...shoe.visible, ...(shoe.holeCard ? [shoe.holeCard] : [])]
  expect(all).toHaveLength(shoe.startingSize)
  for (const rank of RANKS) {
    expect(shoe.counts[rank]).toBe(shoe.remaining.filter(card => card.rank === rank).length)
    expect(all.filter(card => card.rank === rank)).toHaveLength(shoe.startingSize / 13)
  }
}

it.each(tables)('conserves cards and reconciles balances across 30 seeded rounds: %s', (_, rules) => {
  let seed = 73
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32)
  let state = createGame([100_000, 100_000, 100_000, 100_000, 100_000, 100_000], rules, random)
  for (let i = 0; i < 30; i++) {
    const balances = state.seats.map(seat => seat.balanceTicks)
    for (let seat = 0; seat < balances.length; seat++) state = placeBet(state, seat, 101 + seat)
    state = dealRound(state, random)
    for (let turns = 0; state.phase === 'early_surrender' || state.phase === 'player_turn'; turns++) {
      expect(turns).toBeLessThan(300)
      const actions = currentLegalActions(state)
      if (state.phase === 'early_surrender' && random() < 0.8) state = declineEarlySurrender(state, random)
      else state = playAction(state, actions[Math.floor(random() * actions.length)]!, random)
    }
    if (state.phase === 'dealer_turn') state = playDealer(state, random)
    expect(state.phase).toBe('settled')
    expect(state.shoe.holeCard).toBeNull()
    state.seats.forEach((seat, index) => {
      expect(seat.hands.every(hand => hand.settlement !== null)).toBe(true)
      expect(seat.balanceTicks).toBe(balances[index]! + seat.hands.reduce((net, hand) => net + hand.settlement!.netTicks, 0))
    })
    checkCardAccounting(state)
    state = nextRound(state, random)
    checkCardAccounting(state)
  }
})
