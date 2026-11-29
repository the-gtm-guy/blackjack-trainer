import type { ReactNode } from 'react'
import type { Mode } from '../ui/persistence'

export type { Mode }

interface Props {
  mode: Mode
  setMode(m: Mode): void
  settingsOpen: boolean
  openSettings(): void
  openStats(): void
  hudOpen: boolean
  toggleHud(): void
  coachOpen: boolean
  toggleCoach(): void
  /** Compact HUD summary strip; rendered by the app only on small screens. */
  hudSummary?: ReactNode
  /** Expanded compact-HUD overlay. */
  hudOverlay?: ReactNode
}

const top = 'min-h-10 rounded-full border px-3 text-xs font-semibold transition active:scale-95 sm:text-sm'
const on = 'border-amber-300 bg-amber-300 text-amber-950'
const off = 'border-white/25 bg-white/5'

export function TopBar({ mode, setMode, settingsOpen, openSettings, openStats, hudOpen, toggleHud, coachOpen, toggleCoach,
  hudSummary, hudOverlay }: Props) {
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
        <button type="button" aria-haspopup="dialog" onClick={openStats} className={`${top} ${off}`}>Stats</button>
        <button type="button" aria-haspopup="dialog" aria-expanded={settingsOpen} onClick={openSettings} className={`${top} ${settingsOpen ? on : off}`}>Settings</button>
      </div>

      {hudOverlay}

    </header>
  )
}
