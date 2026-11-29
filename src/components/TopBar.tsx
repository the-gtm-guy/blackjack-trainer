import { FELTS } from './Table'
import type { BotSkillPreset } from '../engine'
import type { FeltTheme, TableSetup } from '../ui/useGame'

interface Props {
  theme: FeltTheme
  setTheme(t: FeltTheme): void
  settingsOpen: boolean
  toggleSettings(): void
  coachOpen: boolean
  toggleCoach(): void
  setup: TableSetup
  onNewTable(setup: TableSetup): void
}

const top = 'min-h-10 rounded-full border px-3 text-xs font-semibold transition active:scale-95 sm:text-sm'

export function TopBar({ theme, setTheme, settingsOpen, toggleSettings, coachOpen, toggleCoach, setup, onNewTable }: Props) {
  return (
    <header className="relative z-20 flex items-center justify-between gap-2 border-b border-white/10 bg-black/60 px-3 py-1.5 backdrop-blur">
      <h1 className="font-display text-sm font-bold tracking-wide text-amber-100 sm:text-lg">Blackjack Trainer</h1>
      <div className="flex gap-2">
        <button type="button" aria-pressed={coachOpen} onClick={toggleCoach}
          className={`${top} ${coachOpen ? 'border-amber-300 bg-amber-300 text-amber-950' : 'border-white/25 bg-white/5'}`}>Odds HUD / Coach</button>
        <button type="button" aria-expanded={settingsOpen} onClick={toggleSettings}
          className={`${top} ${settingsOpen ? 'border-amber-300 bg-amber-300 text-amber-950' : 'border-white/25 bg-white/5'}`}>Settings</button>
      </div>

      {settingsOpen ? (
        <div className="absolute right-2 top-full mt-1 w-[min(92vw,320px)] space-y-3 rounded-2xl border border-white/15 bg-stone-950/95 p-4 text-sm shadow-2xl">
          <p className="text-xs text-stone-400">Preview controls. Full rules and table settings arrive in Step 5.</p>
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
