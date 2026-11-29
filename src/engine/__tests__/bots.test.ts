import { describe, expect, it } from 'vitest'
import { chooseBotAction, createSeatConfigs, placeBotBets, stepBotTurn } from '../bots'
import type { BotSeatConfig, SeatConfig } from '../bots'
import { createGame, currentLegalActions, dealRound, declineEarlySurrender, nextRound,
  placeBet, playAction, playDealer, TICKS_PER_MINOR_UNIT } from '../game'
import type { GameState } from '../game'
import { getVisibleRemainingCounts } from '../shoe'
import { evaluateDecision } from '../strategy'
import { RANKS } from '../types'
import type { RandomSource, Rank, Rules } from '../types'
import { rigGame } from './fixtures'

function seeded(seed: number): RandomSource {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32)
}
function botAt(configs: readonly SeatConfig[], index: number): BotSeatConfig {
  const bot = configs[index]
  if (!bot || bot.kind !== 'bot') throw new Error(`Expected bot at ${index}`)
  return bot
}
function fixture(ranks: Rank[], rules: Partial<Rules> = {}, bankroll = 1000) {
  const configs = createSeatConfigs({ botCount: 1, bots: [{ skillLevel: 'experienced' }] }, seeded(10))
  let state = rigGame(ranks, rules, [1000, bankroll])
  state = dealRound(placeBet(state, 1, bankroll === 10 ? 10 : 100), seeded(2))
  return { state, configs, bot: botAt(configs, 1) }
}
function allowed(state: GameState) {
  return state.phase === 'early_surrender' ? [...currentLegalActions(state), 'decline'] : [...currentLegalActions(state)]
}
function checkShoe(state: GameState) {
  const shoe = state.shoe
  if (shoe.kind !== 'finite') return
  const physical = [...shoe.remaining, ...shoe.visible, ...shoe.discard, ...(shoe.holeCard ? [shoe.holeCard] : [])]
  expect(physical).toHaveLength(shoe.startingSize)
  const publicStats = getVisibleRemainingCounts(shoe, state.rules)
  expect(publicStats.cardsRemaining).toBe(shoe.startingSize - shoe.visible.length - shoe.discard.length)
  for (const rank of RANKS) {
    expect(physical.filter(card => card.rank === rank)).toHaveLength(shoe.startingSize / 13)
    expect(shoe.counts[rank]).toBe(shoe.remaining.filter(card => card.rank === rank).length)
    expect(publicStats.counts![rank]).toBe(shoe.startingSize / 13
      - [...shoe.visible, ...shoe.discard].filter(card => card.rank === rank).length)
  }
}

describe('bot seating and seeded generation', () => {
  it('creates one human and up to five uniquely named bots in table order; presets and overrides apply in bot order', () => {
    const configs = createSeatConfigs({ botCount: 5, humanSeatIndex: 2, botSkill: 'moderate',
      human: { name: 'Player', startingBankroll: 2222 },
      bots: [{ skillLevel: 'novice' }, {}, { skillLevel: 'experienced', minBet: 5, maxBet: 12, delayMs: 0 }, {}, {}] }, seeded(13))
    expect(configs.map(c => c.seatIndex)).toEqual([0, 1, 2, 3, 4, 5])
    expect(configs[2]).toEqual({ kind: 'human', seatIndex: 2, name: 'Player', startingBankroll: 2222 })
    const bots = configs.filter((c): c is BotSeatConfig => c.kind === 'bot')
    expect(bots.map(b => b.skillLevel)).toEqual(['novice', 'moderate', 'experienced', 'moderate', 'moderate'])
    expect(new Set(bots.map(b => b.name)).size).toBe(5)
    expect(bots[2]).toMatchObject({ minBet: 5, maxBet: 12, delayMs: 0 })
    expect(createSeatConfigs({ botCount: 0 }, seeded(1))).toHaveLength(1)
    expect(createSeatConfigs({ bots: [{}, {}] }, seeded(1))).toHaveLength(3)
    for (const [draw, skill] of [[0, 'novice'], [0.4, 'moderate'], [0.8, 'experienced']] as const) {
      const mix = createSeatConfigs({ botCount: 1, bots: [{ name: 'Bot', skillLevel: 'random_mix' }] }, () => draw)
      expect(botAt(mix, 1).skillLevel).toBe(skill)
    }
  })

  it('repeats random-mix seats, bets, and decisions with the same seed', () => {
    const run = (seed: number) => {
      const random = seeded(seed)
      const configs = createSeatConfigs({ botCount: 5, botSkill: 'random_mix',
        bots: Array.from({ length: 5 }, () => ({ minBet: 1, maxBet: 20 })) }, random)
      let state = createGame(configs.map(c => c.startingBankroll), {}, random)
      const { bets, state: betState } = placeBotBets(state, configs, random)
      state = dealRound(betState, random)
      const choices: unknown[] = []
      for (let i = 0; state.phase === 'early_surrender' || state.phase === 'player_turn'; i++) {
        expect(i).toBeLessThan(100)
        const result = stepBotTurn(state, configs, random)
        expect(result).not.toBeNull()
        choices.push([result!.seatIndex, result!.action])
        state = result!.state
      }
      if (state.phase === 'dealer_turn') state = playDealer(state, random)
      return { configs, bets, choices, state }
    }
    expect(run(1234)).toEqual(run(1234))
    const mixed = createSeatConfigs({ botCount: 5, botSkill: 'random_mix' }, seeded(1))
    expect(mixed.filter(c => c.kind === 'bot').every(c => ['novice', 'moderate', 'experienced'].includes((c as BotSeatConfig).skillLevel))).toBe(true)
  }, 120_000)

  it('rejects invalid counts, indices, bankrolls, skill, delays, and bet bounds', () => {
    const random = seeded(1)
    for (const botCount of [-1, 6, 1.5]) expect(() => createSeatConfigs({ botCount }, random)).toThrow(RangeError)
    for (const humanSeatIndex of [-1, 2, 0.5]) expect(() => createSeatConfigs({ botCount: 1, humanSeatIndex }, random)).toThrow(RangeError)
    expect(() => createSeatConfigs({ botCount: 0, bots: [{}] }, random)).toThrow(RangeError)
    expect(() => createSeatConfigs({ human: { startingBankroll: -1 } }, random)).toThrow(RangeError)
    expect(() => createSeatConfigs({ botCount: 1, botSkill: 'expert' as never }, random)).toThrow(RangeError)
    for (const bot of [{ minBet: 0 }, { minBet: 3, maxBet: 2 }, { maxBet: 1.2 }, { delayMs: -1 }, { startingBankroll: Infinity }]) {
      expect(() => createSeatConfigs({ botCount: 1, bots: [bot] }, random)).toThrow(RangeError)
    }
  })
})

describe('bot wagering and phase guards', () => {
  it('preserves human and existing bets, caps bets to funds, sits out broke bots, and is idempotent', () => {
    const configs = createSeatConfigs({ botCount: 3, bots: [
      { minBet: 20, maxBet: 20 }, { minBet: 20, maxBet: 20 }, { minBet: 20, maxBet: 20 },
    ] }, seeded(1))
    let original = createGame([100, 7, 0, 100], {}, seeded(2))
    original = placeBet(placeBet(original, 0, 5), 3, 11)
    const result = placeBotBets(original, configs, seeded(3))
    expect(result.bets).toEqual([{ seatIndex: 1, amount: 7 }])
    expect(result.rebuys).toEqual([])
    expect(result.state.seats.map(s => [s.balanceTicks, s.betTicks])).toEqual([[950, 50], [0, 70], [0, 0], [890, 110]])
    expect(original.seats[1]!.betTicks).toBe(0)
    expect(placeBotBets(result.state, configs, seeded(4)).bets).toEqual([])
  })

  it('samples both inclusive bet endpoints and rejects an invalid random value', () => {
    const configs = createSeatConfigs({ botCount: 1, bots: [{ minBet: 3, maxBet: 7 }] }, seeded(1))
    const state = createGame([100, 100], {}, seeded(2))
    expect(placeBotBets(state, configs, () => 0).bets).toEqual([{ seatIndex: 1, amount: 3 }])
    expect(placeBotBets(state, configs, () => 0.999999).bets).toEqual([{ seatIndex: 1, amount: 7 }])
    expect(() => placeBotBets(state, configs, () => 1)).toThrow(RangeError)
  })

  it('reports external rebuys exactly, preserves fractional ticks, and accepts zero rebuy as sit-out', () => {
    const configs = createSeatConfigs({ botCount: 1, bots: [{ startingBankroll: 20, minBet: 10, maxBet: 10 }] }, seeded(1))
    const base = createGame([100, 0], {}, seeded(2))
    const fractional = { ...base, seats: base.seats.map((s, i) => i === 1 ? { ...s, balanceTicks: 5 } : s) }
    const none = placeBotBets(fractional, configs, seeded(3), { autoRebuy: true, rebuyAmount: 0 })
    expect(none.bets).toEqual([])
    expect(none.rebuys).toEqual([])
    const result = placeBotBets(fractional, configs, seeded(3), { autoRebuy: true, rebuyAmount: 7 })
    expect(result.rebuys).toEqual([{ seatIndex: 1, amount: 7, beforeTicks: 5, afterTicks: 75 }])
    expect(result.bets).toEqual([{ seatIndex: 1, amount: 7 }])
    expect(result.state.seats[1]).toMatchObject({ balanceTicks: 5, betTicks: 70 })
    expect(fractional.seats[1]!.balanceTicks).toBe(5)
    expect(() => placeBotBets(base, configs, seeded(4), { autoRebuy: true, rebuyAmount: -1 })).toThrow(RangeError)
    expect(() => placeBotBets(base, [configs[0]!, configs[0]!], seeded(4))).toThrow(RangeError)
  })

  it('does not step for human, betting, dealer, or settled phases and refuses betting outside betting', () => {
    const configs = createSeatConfigs({ botCount: 1 }, seeded(1))
    let state = createGame([1000, 1000], {}, seeded(2))
    expect(stepBotTurn(state, configs, seeded(3))).toBeNull()
    state = dealRound(placeBet(state, 0, 10), seeded(4))
    if (state.phase === 'player_turn') {
      expect(stepBotTurn(state, configs, seeded(3))).toBeNull()
      expect(chooseBotAction(state, botAt(configs, 1), seeded(3))).toBeNull()
      expect(() => placeBotBets(state, configs, seeded(3))).toThrow()
      while (state.phase === 'player_turn') state = playAction(state, 'stand', seeded(4))
    }
    if (state.phase === 'dealer_turn') {
      expect(stepBotTurn(state, configs, seeded(3))).toBeNull()
      state = playDealer(state, seeded(4))
    }
    expect(state.phase).toBe('settled')
    expect(stepBotTurn(state, configs, seeded(3))).toBeNull()
    expect(() => placeBotBets(state, configs, seeded(3))).toThrow()
  })
})

describe('bot decisions', () => {
  it.each([
    ['ordinary player turn', ['10', '6', '6', '9'] as Rank[], {}],
    ['early surrender', ['10', '10', '6', '9'] as Rank[], { surrender: 'early' } as Partial<Rules>],
    ['early decline', ['10', '6', 'K', '9'] as Rank[], { surrender: 'early' } as Partial<Rules>],
  ])('experienced bot chooses and applies the evaluator best action: %s', (_, ranks, rules) => {
    const { state, bot, configs } = fixture(ranks, rules)
    const best = evaluateDecision(state).bestAction
    expect(best).not.toBeNull()
    expect(allowed(state)).toContain(best)
    if (state.phase === 'early_surrender') expect(best).toBe(ranks[1] === '10' ? 'surrender' : 'decline')
    expect(chooseBotAction(state, bot, seeded(1))).toBe(best)
    const result = stepBotTurn(state, configs, seeded(5))
    expect(result).toMatchObject({ seatIndex: 1, action: best, isBot: true })
    const expected = best === 'decline' ? declineEarlySurrender(state, seeded(5)) : playAction(state, best!, seeded(5))
    expect(result!.state).toEqual(expected)
  }, 120_000)

  it('inexperienced bots can decline when surrender is best, while keeping the decision legal', () => {
    const { state, bot } = fixture(['10', '10', '6', '9'], { surrender: 'early' })
    const evaluation = evaluateDecision(state)
    expect(state.phase).toBe('early_surrender')
    expect(evaluation.bestAction).toBe('surrender')
    for (const skill of ['novice', 'moderate'] as const) {
      const choice = chooseBotAction(state, { ...bot, skillLevel: skill }, () => 0)
      expect(choice).toBe('decline')
      expect(allowed(state)).toContain(choice)
      expect(evaluation.evLossFor(choice!)).toBeGreaterThan(0)
    }
  }, 120_000)

  it('all skills respect restricted actions when the bankroll cannot fund doubling or splitting', () => {
    const { state, bot } = fixture(['5', '6', '6', '10'], { doubleRule: '10-11' }, 10)
    expect(state.phase).toBe('player_turn')
    expect(currentLegalActions(state)).not.toContain('double')
    expect(currentLegalActions(state)).not.toContain('split')
    for (const skill of ['novice', 'moderate', 'experienced'] as const) {
      for (const draw of [0, 0.999999]) {
        const choice = chooseBotAction(state, { ...bot, skillLevel: skill }, () => draw)
        expect(allowed(state)).toContain(choice)
        expect(evaluateDecision(state).evLossFor(choice!)).not.toBeNull()
      }
    }
  }, 120_000)

  it('ignores hidden-hole identity and future shoe order for all skills', () => {
    const { state, bot } = fixture(['10', '6', '6', '9'])
    if (state.shoe.kind !== 'finite' || !state.shoe.holeCard) throw new Error('Expected hidden hole')
    const reversed: GameState = { ...state, shoe: { ...state.shoe, remaining: [...state.shoe.remaining].reverse() } }
    const remaining = [...state.shoe.remaining]
    const index = remaining.findIndex(c => c.rank !== state.shoe.holeCard!.rank)
    const newHole = remaining[index]!
    remaining[index] = state.shoe.holeCard
    const counts = Object.fromEntries(RANKS.map(rank => [rank, remaining.filter(c => c.rank === rank).length])) as typeof state.shoe.counts
    const swapped: GameState = { ...state, shoe: { ...state.shoe, remaining, counts, holeCard: newHole } }
    checkShoe(state)
    for (const changed of [reversed, swapped]) {
      checkShoe(changed)
      expect(getVisibleRemainingCounts(changed.shoe, changed.rules)).toEqual(getVisibleRemainingCounts(state.shoe, state.rules))
      expect(evaluateDecision(changed).actionEvaluations).toEqual(evaluateDecision(state).actionEvaluations)
      for (const skill of ['experienced', 'moderate', 'novice'] as const) {
        expect(chooseBotAction(changed, { ...bot, skillLevel: skill }, seeded(42)))
          .toBe(chooseBotAction(state, { ...bot, skillLevel: skill }, seeded(42)))
      }
    }
  }, 120_000)
})

describe('multi-round six-seat bot table', () => {
  it.each(['american_peek', 'european_no_hole_card'] as const)(
    'reconciles exposed cards, best plays, deviations, balances and the shoe for 20 seeded rounds (%s)', holeCardRule => {
      const random = seeded(31) // table seed
      const configs = createSeatConfigs({ botCount: 5, humanSeatIndex: 2,
        human: { startingBankroll: 100_000 }, bots: [
          { skillLevel: 'novice', startingBankroll: 100_000 }, { skillLevel: 'moderate', startingBankroll: 100_000 },
          { skillLevel: 'experienced', startingBankroll: 100_000 }, { skillLevel: 'novice', startingBankroll: 100_000 },
          { skillLevel: 'moderate', startingBankroll: 100_000 },
        ] }, random)
      let state = createGame(configs.map(c => c.startingBankroll), { holeCardRule, surrender: 'early' }, random)
      const decisions = { novice: 0, moderate: 0, experienced: 0 }
      const deviations = { novice: 0, moderate: 0, experienced: 0 }
      for (let round = 0; round < 20; round++) {
        expect(state.phase).toBe('betting')
        const before = state.seats.map(s => s.balanceTicks)
        const placed = placeBotBets(state, configs, random)
        expect(placed.bets).toHaveLength(5)
        expect(placed.rebuys).toEqual([])
        state = dealRound(placeBet(placed.state, 2, 10), random)
        for (let turn = 0; state.phase === 'early_surrender' || state.phase === 'player_turn'; turn++) {
          expect(turn).toBeLessThan(300)
          checkShoe(state)
          const evaluation = evaluateDecision(state)
          expect(evaluation.bestAction).not.toBeNull()
          const seat = state.turn!.seat
          const config = configs[seat]!
          if (config.kind === 'human') {
            expect(stepBotTurn(state, configs, random)).toBeNull()
            const action = evaluation.bestAction!
            state = action === 'decline' ? declineEarlySurrender(state, random) : playAction(state, action, random)
          } else {
            const legal = allowed(state)
            const result = stepBotTurn(state, configs, random)
            expect(result).not.toBeNull()
            expect(result!.seatIndex).toBe(seat)
            expect(legal).toContain(result!.action)
            expect(evaluation.evLossFor(result!.action)).not.toBeNull()
            decisions[config.skillLevel]++
            if (result!.action !== evaluation.bestAction) deviations[config.skillLevel]++
            if (config.skillLevel === 'experienced') expect(result!.action).toBe(evaluation.bestAction)
            state = result!.state
          }
        }
        if (state.phase === 'dealer_turn') state = playDealer(state, random)
        expect(state.phase).toBe('settled')
        expect(state.voidReason).toBeNull()
        expect(state.shoe.holeCard).toBeNull()
        state.seats.forEach((seat, index) => {
          expect(seat.hands.length).toBeGreaterThan(0)
          expect(seat.hands.every(hand => hand.settlement !== null)).toBe(true)
          expect(seat.balanceTicks).toBe(before[index]! + seat.hands.reduce((sum, hand) => sum + hand.settlement!.netTicks, 0))
          expect(seat.betTicks).toBe(10 * TICKS_PER_MINOR_UNIT)
        })
        checkShoe(state)
        state = nextRound(state, random)
        checkShoe(state)
      }
      expect(decisions.novice).toBeGreaterThan(0)
      expect(decisions.moderate).toBeGreaterThan(0)
      expect(decisions.experienced).toBeGreaterThan(0)
      expect(deviations.novice).toBeGreaterThan(0)
      expect(deviations.moderate).toBeGreaterThan(0)
      expect(deviations.experienced).toBe(0)
    }, 240_000)
})
