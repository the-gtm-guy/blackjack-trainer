import { createRules } from '../engine'
import type { Rules } from '../engine'

export interface CasinoPreset {
  readonly id: string
  readonly name: string
  readonly blurb: string
  readonly rules: Rules
}

const preset = (id: string, name: string, blurb: string, overrides: Partial<Rules>): CasinoPreset =>
  ({ id, name, blurb, rules: createRules(overrides) })

export const CASINO_PRESETS: readonly CasinoPreset[] = [
  preset('vegas-strip', 'Vegas Strip 3:2', '6 decks · S17 · double any · DAS · late surrender · dealer peeks', {
    deckCount: 6, blackjackPayout: 1.5, dealerSoft17: 'S17', doubleRule: 'any', doubleAfterSplit: true,
    surrender: 'late', holeCardRule: 'american_peek',
  }),
  preset('vegas-65', 'Vegas 6:5 Tourist Trap', '6 decks · 6:5 · H17 · double any · DAS · no surrender · dealer peeks', {
    deckCount: 6, blackjackPayout: 1.2, dealerSoft17: 'H17', doubleRule: 'any', doubleAfterSplit: true,
    surrender: 'none', holeCardRule: 'american_peek',
  }),
  preset('single-deck', 'Single-Deck High Limit', '1 deck · 3:2 · H17 · double 10–11 · no DAS · no surrender · dealer peeks', {
    deckCount: 1, blackjackPayout: 1.5, dealerSoft17: 'H17', doubleRule: '10-11', doubleAfterSplit: false,
    surrender: 'none', holeCardRule: 'american_peek', penetration: 0.6,
  }),
  preset('european', 'European No-Hole-Card', '6 decks · 3:2 · S17 · double 9–11 · DAS · no surrender · no hole card', {
    deckCount: 6, blackjackPayout: 1.5, dealerSoft17: 'S17', doubleRule: '9-11', doubleAfterSplit: true,
    surrender: 'none', holeCardRule: 'european_no_hole_card',
  }),
  preset('online-rng', 'Online Unlimited RNG', 'Unlimited decks · 3:2 · S17 · double any · DAS · late surrender · dealer peeks', {
    deckCount: 'unlimited', blackjackPayout: 1.5, dealerSoft17: 'S17', doubleRule: 'any', doubleAfterSplit: true,
    surrender: 'late', holeCardRule: 'american_peek',
  }),
]

/** Penetration is a feel setting rather than a house rule, so it does not break a preset match. */
export function matchPreset(rules: Rules): CasinoPreset | null {
  return CASINO_PRESETS.find(p => (Object.keys(p.rules) as Array<keyof Rules>)
    .every(k => k === 'penetration' || p.rules[k] === rules[k])) ?? null
}
