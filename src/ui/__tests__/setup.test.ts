import { describe, expect, it } from 'vitest'
import { createRules } from '../../engine'
import { botSeatIndex, DEFAULT_SETUP, MAX_BOTS, normalizeSetup, randomMixSkills, sameSetup, seatedSkills } from '../setup'

describe('table setup helpers', () => {
  it('normalises counts, the human seat and the skill list', () => {
    const s = normalizeSetup({ ...DEFAULT_SETUP, botCount: 2, humanSeatIndex: 9, botSkills: ['novice'] })
    expect(s.botCount).toBe(2)
    expect(s.humanSeatIndex).toBe(2)
    expect(s.botSkills).toHaveLength(MAX_BOTS)
    expect(s.botSkills[0]).toBe('novice')
  })

  it('random mix is reproducible with an injected source and covers every skill', () => {
    const seq = [0, 0.4, 0.99, 0.5, 0.2]
    const make = () => { let i = 0; return () => seq[i++ % seq.length]! }
    expect(randomMixSkills(make())).toEqual(['novice', 'moderate', 'experienced', 'moderate', 'novice'])
    expect(randomMixSkills(make())).toEqual(randomMixSkills(make()))
    expect(randomMixSkills(() => 0.999999999)).toEqual(Array(MAX_BOTS).fill('experienced'))
  })

  it('maps bots around the human seat', () => {
    expect([0, 1, 2].map(i => botSeatIndex(i, 1))).toEqual([0, 2, 3])
    expect([0, 1, 2].map(i => botSeatIndex(i, 0))).toEqual([1, 2, 3])
  })

  it('compares only the seated bots and every rule', () => {
    const a = { ...DEFAULT_SETUP, botCount: 2 }
    expect(sameSetup(a, { ...a, botSkills: ['experienced', 'moderate', 'experienced', 'experienced', 'experienced'] })).toBe(true)
    expect(sameSetup(a, { ...a, botSkills: ['novice', 'moderate', 'novice', 'novice', 'novice'] })).toBe(false)
    expect(sameSetup(a, { ...a, rules: createRules({ dealerSoft17: 'H17' }) })).toBe(false)
    expect(sameSetup(a, { ...a, humanSeatIndex: 0 })).toBe(false)
    expect(seatedSkills(a)).toHaveLength(2)
  })
})
