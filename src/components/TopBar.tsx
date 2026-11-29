import type { ReactNode } from 'react'
import { FELTS } from './Table'
import type { BotSkillPreset } from '../engine'
import type { FeltTheme, TableSetup } from '../ui/useGame'

export type Mode = 'training' | 'game'

interface Props {
  theme: FeltTheme
  setTheme(t: FeltTheme): void
  mode: Mode
  setMode(m: Mode): void
  settingsOpen: boolean
  toggleSettings(): void
  hudOpen: boolean
  toggleHud(): void
  coachOpen: boolean
  toggleCoach(): void
  /** Compact HUD summary strip; rendered by the app only on small screens. */
  hudSummary?: ReactNode
  /** Expanded compact-HUD overlay. */
  hudOverlay?: ReactNode
  setup: TableSetup
  onNewTable(setup: TableSetup): void
}

const top = 'min-h-10 rounded-full border px-3 text-xs font-semibold transition active:scale-95 sm:text-sm'
const on = 'border-amber-300 bg-amber-300 text-amber-950'
const off = 'border-white/25 bg-white/5'

export function TopBar({ theme, setTheme, mode, setMode, settingsOpen, toggleSettings, hudOpen, toggleHud, coachOpen, toggleCoach,
  hudSummary, hudOverlay, setup, onNewTable }: Props) {
  return (
    <header className="relative z-20 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-white/10 bg-black/60 px-3 py-1.5 backdrop-blur">
      <h1 className="hidden font-display text-lg font-bold tracking-wide text-amber-100 min-[460px]:block">Blackjack Trainer</h1>

      <div role="group" aria-label="Mode" className="flex rounded-full border border-white/25 bg-white/5 p-0.5">
        {(['training', 'game'] as const).map(m => (
          <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}
            className={`min-h-9 rounded-full px-3 text-xs font-semibold transition sm:text-sm ${mode === m ? on : 'text-stone-300'}`}>
            {m === 'training' ? 'Training' : 'Game'}
          </button>
        ))}
      </div>

      {hudOpen ? hudSummary : null}

      <div className="flex gap-1.5 sm:gap-2">
        <button type="button" aria-pressed={hudOpen} onClick={toggleHud} className={`${top} ${hudOpen ? on : off}`}>Odds HUD</button>
        {mode === 'training' ? (
          <button type="button" aria-pressed={coachOpen} onClick={toggleCoach} className={`${top} ${coachOpen ? on : off}`}>Coach</button>
        ) : null}
        <button type="button" aria-expanded={settingsOpen} onClick={toggleSettings} className={`${top} ${settingsOpen ? on : off}`}>Settings</button>
      </div>

      {hudOverlay}

      {settingsOpen ? (
        <div className="absolute right-2 top-full z-30 mt-1 w-[min(92vw,320px)] space-y-3 rounded-2xl border border-white/15 bg-stone-950/95 p-4 text-sm shadow-2xl">
          <p className="text-xs text-stone-400">Preview controls. Full rules and table settings arrive in a later step.</p>
          <fieldset>
            <legend className="mb-1 text-xs uppercase tracking-widest text-stone-400">Felt</legend>
            <div className="flex gap-2">
              {(Object.keys(FELTS) as FeltTheme[]).map(t => (
                <button key={t} type="button" onClick={() => setTheme(t)} aria-pressed={theme === t}
                  className={`flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border text-xs ${theme === t ? 'border-amber-300' : 'border-white/15'}`}>
                  <span className="h-3 w-3 rounded-full" style={{ background: FELTS[t].swatch }} />{FELTS[t].label}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="block">
            <span className="mb-1 block text-xs uppercase tracking-widest text-stone-400">Bots (restarts table)</span>
            <select value={setup.botCount} className="min-h-10 w-full rounded-xl border border-white/15 bg-stone-900 px-2"
              onChange={e => { const botCount = Number(e.target.value)
                onNewTable({ ...setup, botCount, humanSeatIndex: Math.min(setup.humanSeatIndex, botCount) }) }}>
              {[0, 1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} bot{n === 1 ? '' : 's'}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs uppercase tracking-widest text-stone-400">Your seat</span>
            <select value={Math.min(setup.humanSeatIndex, setup.botCount)} className="min-h-10 w-full rounded-xl border border-white/15 bg-stone-900 px-2"
              onChange={e => onNewTable({ ...setup, humanSeatIndex: Number(e.target.value) })}>
              {Array.from({ length: setup.botCount + 1 }, (_, i) => <option key={i} value={i}>Seat {i + 1}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs uppercase tracking-widest text-stone-400">Bot skill</span>
            <select value={setup.botSkill} className="min-h-10 w-full rounded-xl border border-white/15 bg-stone-900 px-2"
              onChange={e => onNewTable({ ...setup, botSkill: e.target.value as BotSkillPreset })}>
              <option value="random_mix">Random mix</option>
              <option value="novice">Novice</option>
              <option value="moderate">Moderate</option>
              <option value="experienced">Experienced</option>
            </select>
          </label>
        </div>
      ) : null}
    </header>
  )
}
