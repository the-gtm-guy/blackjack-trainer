import { describe, expect, it } from 'vitest'
import { betGame, cards } from '../../engine/__tests__/fixtures'
import { createGame, dealRound, getTableEdge, placeBet, playAction } from '../../engine'
import { hudData, liveHandOdds, nextDrawBustProbability, pct, signed } from '../hud'

describe('live hand odds', () => {
  it('is null outside a player decision', () => {
    expect(liveHandOdds(betGame(['10', '6', '10', '10']))).toBeNull()
  })
  it('gives stand odds that sum to one and a next-card bust chance', () => {
    const state = dealRound(betGame(['10', '6', '6', '10']))
    const live = liveHandOdds(state)!
    expect(live.total).toBe(16)
    expect(live.stand.winProb + live.stand.pushProb + live.stand.loseProb).toBeCloseTo(1, 9)
    expect(live.hitBust).toBeGreaterThan(0.5)
    expect(live.hitBust).toBeLessThan(0.7)
  })
  it('never depends on the hidden hole card', () => {
    const a = liveHandOdds(dealRound(betGame(['10', '6', '6', '10'])))!
    const b = liveHandOdds(dealRound(betGame(['10', '6', '6', '2'])))!
    expect(a.stand).toEqual(b.stand)
    expect(a.hitBust).toBe(b.hitBust)
  })
  it('omits the bust chance when hitting is not legal', () => {
    const state = dealRound(betGame(['10', '6', '10', '10'], { surrender: 'early' }))
    expect(state.phase).toBe('early_surrender')
    expect(liveHandOdds(state)!.hitBust).toBeNull()
  })
  it('updates after a card is drawn', () => {
    const state = dealRound(betGame(['10', '6', '2', '10', '5']))
    const hit = playAction(state, 'hit')
    expect(liveHandOdds(hit)!.total).toBe(17)
  })
  it('computes bust chance from public probabilities', () => {
    const probs = Object.fromEntries(['2','3','4','5','6','7','8','9','10','J','Q','K','A'].map(r => [r, 1 / 13])) as never
    expect(nextDrawBustProbability(cards('10', '6'), probs)).toBeCloseTo(8 / 13, 12)
    expect(nextDrawBustProbability(cards('10', '5'), probs)).toBeCloseTo(7 / 13, 12)
  })
})

describe('hud data', () => {
  it('reports the table edge and public shoe stats', () => {
    const state = dealRound(betGame(['10', '6', '6', '10']))
    const data = hudData(state, null)
    expect(data.houseEdge).toBe(getTableEdge(state.rules).houseEdge)
    expect(data.playerRtp).toBeCloseTo(1 - data.houseEdge, 12)
    // Three face-up cards are public; the hole card is still unseen.
    expect(data.shoe.cardsRemaining).toBe(52 - 3)
    expect(data.shoe.runningCount).toBeDefined()
  })
  it('handles an unlimited shoe', () => {
    const state = dealRound(placeBet(createGame([1000], { deckCount: 'unlimited' }), 0, 100))
    const data = hudData(state, null)
    expect(data.shoe.cardsRemaining).toBe(Infinity)
    expect(data.shoe.runningCount).toBeUndefined()
  })
  it('formats', () => {
    expect(pct(0.1234)).toBe('12.3%')
    expect(signed(-1.26)).toBe('−1.3')
    expect(signed(2)).toBe('+2.0')
  })
})
