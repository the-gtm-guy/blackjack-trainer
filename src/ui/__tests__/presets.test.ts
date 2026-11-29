import { describe, expect, it } from 'vitest'
import { createGame, createRules, DEFAULT_RULES, getTableEdge } from '../../engine'
import type { Rules } from '../../engine'
import { CASINO_PRESETS, matchPreset } from '../presets'

const byId = (id: string) => CASINO_PRESETS.find(p => p.id === id)!

describe('casino presets', () => {
  it('offers the five requested tables with unique ids', () => {
    expect(CASINO_PRESETS.map(p => p.name)).toEqual([
      'Vegas Strip 3:2', 'Vegas 6:5 Tourist Trap', 'Single-Deck High Limit', 'European No-Hole-Card', 'Online Unlimited RNG',
    ])
    expect(new Set(CASINO_PRESETS.map(p => p.id)).size).toBe(5)
  })

  it.each(CASINO_PRESETS.map(p => [p.name, p] as const))('%s passes createRules() unchanged and can start a game', (_name, p) => {
    expect(createRules(p.rules)).toEqual(p.rules)
    expect(() => createGame([1000], p.rules)).not.toThrow()
    const edge = getTableEdge(p.rules)
    expect(edge.houseEdge + edge.playerRtp).toBeCloseTo(1, 12)
  })

  it('matches every field of the spec', () => {
    const pick = (r: Rules) => ({
      deckCount: r.deckCount, blackjackPayout: r.blackjackPayout, dealerSoft17: r.dealerSoft17, doubleRule: r.doubleRule,
      doubleAfterSplit: r.doubleAfterSplit, surrender: r.surrender, holeCardRule: r.holeCardRule,
    })
    expect(pick(byId('vegas-strip').rules)).toEqual({ deckCount: 6, blackjackPayout: 1.5, dealerSoft17: 'S17', doubleRule: 'any',
      doubleAfterSplit: true, surrender: 'late', holeCardRule: 'american_peek' })
    expect(pick(byId('vegas-65').rules)).toEqual({ deckCount: 6, blackjackPayout: 1.2, dealerSoft17: 'H17', doubleRule: 'any',
      doubleAfterSplit: true, surrender: 'none', holeCardRule: 'american_peek' })
    expect(pick(byId('single-deck').rules)).toEqual({ deckCount: 1, blackjackPayout: 1.5, dealerSoft17: 'H17', doubleRule: '10-11',
      doubleAfterSplit: false, surrender: 'none', holeCardRule: 'american_peek' })
    expect(pick(byId('european').rules)).toEqual({ deckCount: 6, blackjackPayout: 1.5, dealerSoft17: 'S17', doubleRule: '9-11',
      doubleAfterSplit: true, surrender: 'none', holeCardRule: 'european_no_hole_card' })
    expect(pick(byId('online-rng').rules)).toEqual({ deckCount: 'unlimited', blackjackPayout: 1.5, dealerSoft17: 'S17', doubleRule: 'any',
      doubleAfterSplit: true, surrender: 'late', holeCardRule: 'american_peek' })
  })

  it('ranks the tourist trap as clearly worse for the player than the Strip', () => {
    expect(getTableEdge(byId('vegas-65').rules).houseEdge).toBeGreaterThan(getTableEdge(byId('vegas-strip').rules).houseEdge + 0.01)
  })

  it('recognises a preset, ignoring penetration, and reports custom rules as null', () => {
    const strip = byId('vegas-strip').rules
    expect(matchPreset(strip)?.id).toBe('vegas-strip')
    expect(matchPreset(createRules({ ...strip, penetration: 0.9 }))?.id).toBe('vegas-strip')
    expect(matchPreset(createRules({ ...strip, maxSplits: 4 }))).toBeNull()
    expect(matchPreset(DEFAULT_RULES)).toBeNull()
  })
})
