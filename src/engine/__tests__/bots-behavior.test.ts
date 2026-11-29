import { describe, expect, it } from 'vitest'
import { chooseBotAction, createSeatConfigs } from '../bots'
import type { BotSeatConfig, BotSkill } from '../bots'
import { currentLegalActions, dealRound, placeBet } from '../game'
import { evaluateDecision } from '../strategy'
import type { Rank, Rules } from '../types'
import { rigGame } from './fixtures'

function scenario(ranks: Rank[], skillLevel: BotSkill, rules: Partial<Rules> = {}) {
  const configs = createSeatConfigs({ botCount: 1, bots: [{ skillLevel }] }, () => 0.5)
  const bot = configs[1] as BotSeatConfig
  const state = dealRound(placeBet(rigGame(ranks, { deckCount: 6, ...rules }, [1000, 1000]), 1, 10), () => 0.5)
  return { bot, state }
}

describe('recognizable skill-based behaviors', () => {
  it('novices never surrender, even when it is the best late-surrender move', () => {
    const { state, bot } = scenario(['10', '10', '6', '9'], 'novice', { surrender: 'late' })
    expect(evaluateDecision(state).bestAction).toBe('surrender')
    for (const random of [() => 0, () => 0.999]) {
      const action = chooseBotAction(state, bot, random)
      expect(action).not.toBe('surrender')
      expect(currentLegalActions(state)).toContain(action)
    }
  })

  it('novices sometimes stand on a stiff hand against a strong upcard', () => {
    const { state, bot } = scenario(['10', '10', '6', '9'], 'novice')
    expect(chooseBotAction(state, bot, () => 0)).toBe('stand')
    expect(chooseBotAction(state, bot, () => 0.999)).toBe('hit')
  })

  it('novices occasionally split tens against a dealer six', () => {
    const { state, bot } = scenario(['10', '6', 'K', '9'], 'novice')
    expect(evaluateDecision(state).bestAction).toBe('stand')
    expect(chooseBotAction(state, bot, () => 0)).toBe('split')
    expect(chooseBotAction(state, bot, () => 0.999)).toBe('stand')
  })

  it('moderate players sometimes miss a soft double and stand on soft 18 versus nine', () => {
    const softDouble = scenario(['A', '6', '7', '9'], 'moderate')
    expect(evaluateDecision(softDouble.state).bestAction).toBe('double')
    expect(chooseBotAction(softDouble.state, softDouble.bot, () => 0)).not.toBe('double')
    expect(chooseBotAction(softDouble.state, softDouble.bot, () => 0.999)).toBe('double')
    const soft18 = scenario(['A', '9', '7', '7'], 'moderate')
    expect(evaluateDecision(soft18.state).bestAction).toBe('hit')
    expect(chooseBotAction(soft18.state, soft18.bot, () => 0)).toBe('stand')
    expect(chooseBotAction(soft18.state, soft18.bot, () => 0.999)).toBe('hit')
  })

  it('moderate players sometimes hesitate to split eights against ten', () => {
    const { state, bot } = scenario(['8', '10', '8', '9'], 'moderate')
    expect(evaluateDecision(state).bestAction).toBe('split')
    const mistake = chooseBotAction(state, bot, () => 0)
    expect(mistake).not.toBe('split')
    expect(currentLegalActions(state)).toContain(mistake)
    expect(chooseBotAction(state, bot, () => 0.999)).toBe('split')
  })
})
