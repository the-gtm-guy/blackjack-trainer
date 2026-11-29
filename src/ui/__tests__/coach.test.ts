import { describe, expect, it } from 'vitest'
import { betGame } from '../../engine/__tests__/fixtures'
import { dealRound, evaluateDecision } from '../../engine'
import type { GameState } from '../../engine'
import { buildFeedback, formatEvLoss, formatEv, hintButtonLabel, hintSections, nextTier, turnKey } from '../coach'
import type { CoachTier } from '../coach'

// Player 10,10 vs dealer 6 (hole 10): standing is clearly best, hitting is clearly a mistake.
const standSpot = () => dealRound(betGame(['10', '6', '10', '10']))
const evaluate = (state: GameState) => evaluateDecision(state)

describe('coach tier progression', () => {
  it('advances one tier per click and saturates at the reveal', () => {
    let tier: CoachTier = 0
    const seen: CoachTier[] = []
    for (let i = 0; i < 5; i++) { tier = nextTier(tier); seen.push(tier) }
    expect(seen).toEqual([1, 2, 3, 3, 3])
  })
  it('labels the button for the next step', () => {
    expect([0, 1, 2, 3].map(t => hintButtonLabel(t as CoachTier))).toEqual(['Hint', 'Show math', 'Reveal', 'Revealed'])
  })
  it('reveals nothing before the first click', () => {
    expect(hintSections(evaluate(standSpot()), 0)).toEqual([])
    expect(hintSections(null, 3)).toEqual([])
  })
  it('stacks sections tier by tier without leaking the answer early', () => {
    const state = standSpot()
    const evaluation = evaluate(state)
    const one = hintSections(evaluation, 1)
    expect(one.map(s => s.tier)).toEqual([1])
    expect(one[0]!.moves).toBeUndefined()
    expect(one[0]!.text).toBe(evaluation.coachHint.nudge.text)

    const two = hintSections(evaluation, 2)
    expect(two.map(s => s.tier)).toEqual([1, 2])
    expect(two[1]!.moves).toHaveLength(2)
    expect(two[1]!.moves![0]).toMatchObject({ ev: expect.stringMatching(/% EV$/), win: expect.stringMatching(/%$/), bust: expect.stringMatching(/%$/) })

    const three = hintSections(evaluation, 3)
    expect(three.map(s => s.tier)).toEqual([1, 2, 3])
    expect(three[2]!.title).toBe('Best play: Stand')
    expect(three[2]!.text).toBe(evaluation.coachHint.reveal.text)
  })
})

describe('turn key', () => {
  it('is stable within a decision and changes after the hand changes', () => {
    const state = standSpot()
    expect(turnKey(state, 0)).toBe(turnKey(state, 0))
    expect(turnKey(state, 0)).not.toBe(turnKey(state, 1))
    const hand = state.seats[0]!.hands[0]!
    const later: GameState = { ...state, seats: [{ ...state.seats[0]!, hands: [{ ...hand, decisions: 1 }] }] }
    expect(turnKey(later, 0)).not.toBe(turnKey(state, 0))
  })
  it('is null when nobody has a decision', () => {
    expect(turnKey(betGame(['10', '6', '10', '10']), 0)).toBeNull()
  })
})

describe('post-move feedback', () => {
  it('marks the best action optimal', () => {
    const evaluation = evaluate(standSpot())
    expect(evaluation.bestAction).toBe('stand')
    const feedback = buildFeedback(evaluation, 'stand')!
    expect(feedback).toMatchObject({ optimal: true, label: 'Optimal Play', evLoss: 0 })
  })
  it('reports the EV given up by a mistake, matching the engine', () => {
    const evaluation = evaluate(standSpot())
    const feedback = buildFeedback(evaluation, 'hit')!
    expect(feedback.optimal).toBe(false)
    expect(feedback.evLoss).toBeCloseTo(evaluation.evLossFor('hit')!, 12)
    expect(feedback.label).toMatch(/^Suboptimal: −\d+\.\d{2}% EV$/)
    expect(feedback.explanation).toContain('You chose Hit.')
    expect(feedback.explanation).toContain(evaluation.coachHint.reveal.text)
    expect(feedback.moves).toHaveLength(2)
  })
  it('returns null for an unknown move or no evaluation', () => {
    expect(buildFeedback(null, 'hit')).toBeNull()
    expect(buildFeedback(evaluate(standSpot()), 'surrender')).toBeNull()
  })
})

describe('formatting', () => {
  it('formats EV loss to two decimals and flags negligible gaps', () => {
    expect(formatEvLoss(0.01234)).toBe('Suboptimal: −1.23% EV')
    expect(formatEvLoss(0.00001)).toBe('Suboptimal: <0.01% EV')
  })
  it('signs EV', () => {
    expect(formatEv(0.1)).toBe('+10.00% EV')
    expect(formatEv(-0.0456)).toBe('−4.56% EV')
  })
})
