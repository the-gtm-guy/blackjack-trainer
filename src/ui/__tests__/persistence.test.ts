import { describe, expect, it } from 'vitest'
import { createRules } from '../../engine'
import { DEFAULT_PREFS, loadPrefs, sanitizePrefs, savePrefs, STORAGE_KEY } from '../persistence'
import type { Prefs } from '../persistence'
import { CASINO_PRESETS } from '../presets'
import { DEFAULT_SETUP } from '../setup'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v) },
  }
}
const sample = (): Prefs => ({
  theme: 'burgundy', mode: 'game',
  setup: { botCount: 4, humanSeatIndex: 2, botSkills: ['novice', 'novice', 'experienced', 'moderate', 'experienced'],
    rules: CASINO_PRESETS[4]!.rules },
})

describe('preference persistence', () => {
  it('round-trips saved preferences', () => {
    const storage = memoryStorage()
    expect(savePrefs(sample(), storage)).toBe(true)
    expect(storage.data.has(STORAGE_KEY)).toBe(true)
    expect(loadPrefs(storage)).toEqual(sample())
  })

  it('falls back to defaults when nothing is stored or storage is unavailable', () => {
    expect(loadPrefs(memoryStorage())).toEqual(DEFAULT_PREFS)
    expect(loadPrefs(null)).toEqual(DEFAULT_PREFS)
    expect(savePrefs(sample(), null)).toBe(false)
  })

  it('survives invalid JSON and throwing storage', () => {
    expect(loadPrefs(memoryStorage({ [STORAGE_KEY]: '{not json' }))).toEqual(DEFAULT_PREFS)
    expect(loadPrefs({ getItem: () => { throw new Error('blocked') } })).toEqual(DEFAULT_PREFS)
    expect(savePrefs(sample(), { setItem: () => { throw new Error('quota') } })).toBe(false)
  })

  it('repairs each bad field on its own and keeps the good ones', () => {
    const prefs = sanitizePrefs({
      theme: 'neon', mode: 'game',
      setup: { botCount: 99, humanSeatIndex: -4, botSkills: ['experienced', 'wizard', 'novice'],
        rules: { deckCount: 8, blackjackPayout: 1.2 } },
    })
    expect(prefs.theme).toBe('emerald')
    expect(prefs.mode).toBe('game')
    expect(prefs.setup.botCount).toBe(5)
    expect(prefs.setup.humanSeatIndex).toBe(0)
    expect(prefs.setup.botSkills.slice(0, 3)).toEqual(['experienced', DEFAULT_SETUP.botSkills[1], 'novice'])
    expect(prefs.setup.rules).toEqual(createRules({ deckCount: 8, blackjackPayout: 1.2 }))
  })

  it('rejects rules the engine would refuse', () => {
    const prefs = sanitizePrefs({ setup: { rules: { deckCount: 7 } } })
    expect(prefs.setup.rules).toEqual(DEFAULT_SETUP.rules)
    expect(sanitizePrefs({ setup: { rules: { penetration: 0.2 } } }).setup.rules).toEqual(DEFAULT_SETUP.rules)
  })

  it('keeps the human seat inside the table after clamping', () => {
    const { setup } = sanitizePrefs({ setup: { botCount: 1, humanSeatIndex: 5 } })
    expect(setup.botCount).toBe(1)
    expect(setup.humanSeatIndex).toBe(1)
  })

  it.each([null, 42, 'text', [], undefined])('returns defaults for non-object input %j', raw => {
    expect(sanitizePrefs(raw)).toEqual(DEFAULT_PREFS)
  })

  it('never persists transient game data', () => {
    const storage = memoryStorage()
    savePrefs(sample(), storage)
    expect(Object.keys(JSON.parse(storage.data.get(STORAGE_KEY)!)).sort()).toEqual(['mode', 'setup', 'theme'])
  })
})
