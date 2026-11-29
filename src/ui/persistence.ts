import { createRules } from '../engine'
import type { Rules } from '../engine'
import { BOT_SKILLS, DEFAULT_SETUP, FELT_THEMES, normalizeSetup } from './setup'
import type { FeltTheme, TableSetup } from './setup'

export type Mode = 'training' | 'game'
export interface Prefs {
  readonly theme: FeltTheme
  readonly mode: Mode
  readonly setup: TableSetup
}

export const STORAGE_KEY = 'blackjack-trainer:prefs:v1'
export const DEFAULT_PREFS: Prefs = { theme: 'emerald', mode: 'training', setup: DEFAULT_SETUP }

type Reader = Pick<Storage, 'getItem'>
type Writer = Pick<Storage, 'setItem'>

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * Turn anything that came out of storage into valid prefs. Every field falls back to its
 * default on its own, so one corrupt value never throws away the rest.
 */
export function sanitizePrefs(raw: unknown): Prefs {
  if (!isRecord(raw)) return DEFAULT_PREFS
  const theme = FELT_THEMES.includes(raw.theme as FeltTheme) ? raw.theme as FeltTheme : DEFAULT_PREFS.theme
  const mode: Mode = raw.mode === 'game' || raw.mode === 'training' ? raw.mode : DEFAULT_PREFS.mode
  const s = isRecord(raw.setup) ? raw.setup : {}
  let rules: Rules = DEFAULT_SETUP.rules
  if (isRecord(s.rules)) {
    try { rules = createRules(s.rules as Partial<Rules>) } catch { /* invalid rules: keep defaults */ }
  }
  const skills = Array.isArray(s.botSkills) ? s.botSkills : []
  const botSkills = DEFAULT_SETUP.botSkills.map((fallback, i) =>
    BOT_SKILLS.includes(skills[i]) ? skills[i] : fallback)
  const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
  return {
    theme, mode,
    setup: normalizeSetup({
      botCount: num(s.botCount, DEFAULT_SETUP.botCount),
      humanSeatIndex: num(s.humanSeatIndex, DEFAULT_SETUP.humanSeatIndex),
      botSkills, rules,
    }),
  }
}

/** Never throws: storage can be missing, full, blocked or hold invalid JSON. */
export function loadPrefs(storage: Reader | null | undefined = defaultStorage()): Prefs {
  if (!storage) return DEFAULT_PREFS
  try {
    const text = storage.getItem(STORAGE_KEY)
    return text ? sanitizePrefs(JSON.parse(text)) : DEFAULT_PREFS
  } catch { return DEFAULT_PREFS }
}

/** Returns false when the write failed. */
export function savePrefs(prefs: Prefs, storage: Writer | null | undefined = defaultStorage()): boolean {
  if (!storage) return false
  try { storage.setItem(STORAGE_KEY, JSON.stringify(prefs)); return true } catch { return false }
}

function defaultStorage(): Storage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}
