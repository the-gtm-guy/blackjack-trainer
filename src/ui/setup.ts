import { createRules } from '../engine'
import type { BotSkill, RandomSource, Rules } from '../engine'

export type FeltTheme = 'emerald' | 'navy' | 'burgundy'
export const FELT_THEMES: readonly FeltTheme[] = ['emerald', 'navy', 'burgundy']
export const BOT_SKILLS: readonly BotSkill[] = ['novice', 'moderate', 'experienced']
export const MAX_BOTS = 5

/** Everything that defines a table. Changing any of it starts a fresh shoe and round. */
export interface TableSetup {
  readonly botCount: number
  /** Index among all seats, 0 through botCount. */
  readonly humanSeatIndex: number
  /** One entry per possible bot (always MAX_BOTS long); only the first botCount are seated. */
  readonly botSkills: readonly BotSkill[]
  readonly rules: Rules
}

export const DEFAULT_BOT_SKILLS: readonly BotSkill[] = ['experienced', 'moderate', 'novice', 'moderate', 'novice']
export const DEFAULT_SETUP: TableSetup = {
  botCount: 3, humanSeatIndex: 1, botSkills: DEFAULT_BOT_SKILLS, rules: createRules(),
}

/** Keep seat and skill fields consistent after any edit. */
export function normalizeSetup(setup: TableSetup): TableSetup {
  const botCount = Math.min(MAX_BOTS, Math.max(0, Math.trunc(setup.botCount)))
  const humanSeatIndex = Math.min(botCount, Math.max(0, Math.trunc(setup.humanSeatIndex)))
  const botSkills = Array.from({ length: MAX_BOTS }, (_, i) => setup.botSkills[i] ?? DEFAULT_BOT_SKILLS[i]!)
  return { ...setup, botCount, humanSeatIndex, botSkills }
}

/** Independent random skill for every possible bot. Pass a seeded source in tests. */
export function randomMixSkills(random: RandomSource): BotSkill[] {
  return Array.from({ length: MAX_BOTS }, () => BOT_SKILLS[Math.min(BOT_SKILLS.length - 1, Math.floor(random() * BOT_SKILLS.length))]!)
}

/** Skills of the seated bots only. */
export const seatedSkills = (setup: TableSetup) => setup.botSkills.slice(0, setup.botCount)

export function sameSetup(a: TableSetup, b: TableSetup): boolean {
  const x = normalizeSetup(a), y = normalizeSetup(b)
  return x.botCount === y.botCount && x.humanSeatIndex === y.humanSeatIndex
    && seatedSkills(x).every((s, i) => s === seatedSkills(y)[i])
    && (Object.keys(x.rules) as Array<keyof Rules>).every(k => x.rules[k] === y.rules[k])
}

/** Seat number (0-based) held by the n-th bot, skipping the human's seat. */
export const botSeatIndex = (botIndex: number, humanSeatIndex: number) => (botIndex < humanSeatIndex ? botIndex : botIndex + 1)

export const PAYOUT_LABEL: Record<Rules['blackjackPayout'], string> = { 1.5: '3:2', 1.2: '6:5', 1: '1:1' }
