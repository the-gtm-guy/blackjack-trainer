import { createGame, placeBet } from '../game'
import type { GameState } from '../game'
import type { Card, Rank, Rules } from '../types'

export const cards = (...ranks: Rank[]): Card[] => ranks.map(rank => ({ rank, suit: 'hearts' }))
export function rigGame(ranks: readonly Rank[], rules: Partial<Rules> = {}, bankrolls: readonly number[] = [1000]): GameState {
  const state = createGame(bankrolls, { deckCount: 1, ...rules }, () => 0.5)
  const shoe = state.shoe
  if (shoe.kind !== 'finite') throw new Error('Fixture requires a finite shoe')
  const remaining = [...shoe.remaining]
  const front = ranks.map(rank => {
    const index = remaining.findIndex(card => card.rank === rank)
    if (index < 0) throw new Error(`Fixture exceeds shoe inventory for rank ${rank}`)
    return remaining.splice(index, 1)[0]!
  })
  return { ...state, shoe: { ...shoe, remaining: [...remaining, ...front.reverse()] } }
}
export function betGame(ranks: readonly Rank[], rules: Partial<Rules> = {}, wager = 100, bankroll = 1000) {
  return placeBet(rigGame(ranks, rules, [bankroll]), 0, wager)
}
