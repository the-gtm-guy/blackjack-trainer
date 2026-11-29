import { describe, expect, it } from 'vitest'
import { betGame } from '../../engine/__tests__/fixtures'
import { dealRound, evaluateDecision, playAction, playDealer, TICKS_PER_MINOR_UNIT } from '../../engine'
import {
  accuracy, EMPTY_STATS, formatAccuracy, formatEvLost, formatNet, gradeDecision, netDollars, recordDecision, recordRound,
} from '../stats'

const hand = (outcome: Parameters<typeof recordRound>[1][number]['outcome'], units: number) => ({ outcome, netTicks: units * TICKS_PER_MINOR_UNIT })

describe('session stats: rounds', () => {
  it('starts empty', () => {
    expect(EMPTY_STATS).toMatchObject({ hands: 0, wins: 0, losses: 0, pushes: 0, blackjacks: 0, netTicks: 0 })
    expect(netDollars(EMPTY_STATS)).toBe(0)
  })

  it('counts each outcome once and sums net profit', () => {
    const s = recordRound(EMPTY_STATS, [hand('win', 100), hand('loss', -50), hand('push', 0), hand('blackjack', 150), hand('loss', -100)])
    expect(s).toMatchObject({ hands: 5, wins: 1, losses: 2, pushes: 1, blackjacks: 1 })
    expect(s.wins + s.losses + s.pushes + s.blackjacks).toBe(s.hands)
    expect(netDollars(s)).toBe(100)
  })

  it('treats a surrender as a loss and ignores voided hands', () => {
    const s = recordRound(EMPTY_STATS, [hand('surrender', -25), hand('void', 0)])
    expect(s).toMatchObject({ hands: 1, losses: 1 })
    expect(netDollars(s)).toBe(-25)
  })

  it('counts split hands separately and accumulates across rounds without mutating', () => {
    const first = recordRound(EMPTY_STATS, [hand('win', 20), hand('loss', -20)])
    const second = recordRound(first, [hand('win', 10)])
    expect(first.hands).toBe(2)
    expect(second).toMatchObject({ hands: 3, wins: 2, losses: 1 })
    expect(netDollars(second)).toBe(10)
  })

  it('keeps fractional dollars exact', () => {
    const s = recordRound(EMPTY_STATS, [{ outcome: 'blackjack', netTicks: 375 }, { outcome: 'loss', netTicks: -50 }])
    expect(netDollars(s)).toBe(32.5)
  })
})

describe('session stats: decisions', () => {
  it('has no accuracy before the first decision', () => {
    expect(accuracy(EMPTY_STATS)).toBeNull()
    expect(formatAccuracy(EMPTY_STATS)).toBe('—')
  })

  it('computes accuracy as optimal over total and totals EV lost in dollars', () => {
    let s = EMPTY_STATS
    s = recordDecision(s, { optimal: true, evLoss: 0 }, 50)
    s = recordDecision(s, { optimal: true, evLoss: 0 }, 50)
    s = recordDecision(s, { optimal: false, evLoss: 0.2 }, 50)   // 10 dollars
    s = recordDecision(s, { optimal: false, evLoss: 0.05 }, 100) // 5 dollars
    expect(s).toMatchObject({ decisions: 4, optimalDecisions: 2 })
    expect(accuracy(s)).toBe(0.5)
    expect(formatAccuracy(s)).toBe('50.0%')
    expect(s.evLostDollars).toBeCloseTo(15, 12)
    expect(formatEvLost(s.evLostDollars)).toBe('$15.00')
  })

  it('skips decisions that cannot be graded', () => {
    expect(recordDecision(EMPTY_STATS, null, 10)).toBe(EMPTY_STATS)
  })

  it('does not charge EV for optimal moves even if a wager is large', () => {
    expect(recordDecision(EMPTY_STATS, { optimal: true, evLoss: 0 }, 500).evLostDollars).toBe(0)
  })

  it('grades real decisions: standing on 20 is optimal, hitting it is a costly mistake', () => {
    const evaluation = evaluateDecision(dealRound(betGame(['10', '6', '10', '10'])))
    expect(gradeDecision(evaluation, 'stand')).toEqual({ optimal: true, evLoss: 0 })
    const bad = gradeDecision(evaluation, 'hit')!
    expect(bad.optimal).toBe(false)
    expect(bad.evLoss).toBeGreaterThan(0.5)
    expect(gradeDecision(evaluation, 'decline')).toBeNull()
    expect(gradeDecision(null, 'stand')).toBeNull()
  })

  it('feeds graded decisions into accuracy and EV lost end to end', () => {
    const evaluation = evaluateDecision(dealRound(betGame(['10', '6', '10', '10'])))
    let s = recordDecision(EMPTY_STATS, gradeDecision(evaluation, 'stand'), 10)
    s = recordDecision(s, gradeDecision(evaluation, 'hit'), 10)
    expect(accuracy(s)).toBe(0.5)
    expect(s.evLostDollars).toBeCloseTo(gradeDecision(evaluation, 'hit')!.evLoss * 10, 12)
  })
})

describe('session stats: real engine settlements', () => {
  it('records a natural as a blackjack paying 3:2 and a stood 20 against a dealer bust as a win', () => {
    const natural = dealRound(betGame(['A', '6', 'K', '10'], {}, 100))
    const settledNatural = natural.phase === 'dealer_turn' ? playDealer(natural) : natural
    expect(settledNatural.phase).toBe('settled')
    const a = recordRound(EMPTY_STATS, settledNatural.seats[0]!.hands.map(h => h.settlement!))
    expect(a).toMatchObject({ hands: 1, blackjacks: 1, wins: 0 })
    expect(netDollars(a)).toBe(150)

    // Player 10+10 vs dealer 6 + 10 (16) who must draw a 10 and bust.
    const stood = playAction(dealRound(betGame(['10', '6', '10', '10', '10'], {}, 100)), 'stand')
    const done = stood.phase === 'dealer_turn' ? playDealer(stood) : stood
    expect(done.phase).toBe('settled')
    const b = recordRound(EMPTY_STATS, done.seats[0]!.hands.map(h => h.settlement!))
    expect(b).toMatchObject({ hands: 1, wins: 1, blackjacks: 0 })
    expect(netDollars(b)).toBe(100)
  })
})

describe('formatting', () => {
  it('formats signed money with a real minus sign', () => {
    expect(formatNet(0)).toBe('$0')
    expect(formatNet(12.5)).toBe('+$12.50')
    expect(formatNet(-3)).toBe('−$3')
    expect(formatNet(1234.5)).toBe('+$1,234.50')
  })
})
