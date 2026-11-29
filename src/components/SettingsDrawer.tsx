import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { FELTS } from './Table'
import { getTableEdge } from '../engine'
import type { BotSkill, DeckCount, Rules } from '../engine'
import { CASINO_PRESETS, matchPreset } from '../ui/presets'
import {
  BOT_SKILLS, botSeatIndex, FELT_THEMES, MAX_BOTS, normalizeSetup, PAYOUT_LABEL, randomMixSkills, sameSetup, seatedSkills,
} from '../ui/setup'
import type { FeltTheme, TableSetup } from '../ui/setup'

type Tab = 'presets' | 'rules' | 'table'
const TABS: ReadonlyArray<{ id: Tab; label: string }> = [
  { id: 'presets', label: 'Presets' }, { id: 'rules', label: 'Rules' }, { id: 'table', label: 'Table & Bots' },
]
const DECKS: readonly DeckCount[] = [1, 2, 3, 4, 6, 8, 'unlimited']
const SKILL_LABEL: Record<BotSkill, string> = { novice: 'Novice', moderate: 'Moderate', experienced: 'Experienced' }

interface Props {
  setup: TableSetup
  theme: FeltTheme
  onTheme(theme: FeltTheme): void
  /** Starts a fresh shoe and round with this setup. */
  onApply(setup: TableSetup): void
  onClose(): void
}

function Segmented<T extends string | number | boolean>({ label, value, options, onChange, disabled }: {
  label: string
  value: T
  options: ReadonlyArray<{ value: T; label: string }>
  onChange(value: T): void
  disabled?: boolean
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map(o => (
        <button key={String(o.value)} type="button" disabled={disabled} aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-10 min-w-10 flex-1 rounded-xl border px-2.5 text-xs font-semibold transition active:scale-95 disabled:opacity-40 ${
            value === o.value ? 'border-amber-300 bg-amber-300 text-amber-950' : 'border-white/20 bg-white/5 text-stone-200'}`}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-widest text-stone-400">{label}</span>
        {hint ? <span className="text-[11px] text-stone-500">{hint}</span> : null}
      </div>
      {children}
    </div>
  )
}

export function SettingsDrawer({ setup, theme, onTheme, onApply, onClose }: Props) {
  const [tab, setTab] = useState<Tab>('presets')
  const [draft, setDraft] = useState(() => normalizeSetup(setup))
  const closeRef = useRef<HTMLButtonElement>(null)
  const rules = draft.rules
  const edge = useMemo(() => getTableEdge(rules), [rules])
  const active = matchPreset(rules)
  const dirty = !sameSetup(draft, setup)
  const unlimited = rules.deckCount === 'unlimited'

  // Focus the close button once on open. The parent re-renders constantly while bots play, so the
  // Escape handler reads the latest onClose from a ref instead of re-subscribing (and re-focusing).
  const closeLatest = useRef(onClose)
  useEffect(() => { closeLatest.current = onClose })
  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeLatest.current() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const edit = (patch: Partial<TableSetup>) => setDraft(d => normalizeSetup({ ...d, ...patch }))
  const setRules = (patch: Partial<Rules>) => edit({ rules: { ...rules, ...patch } })
  const apply = (next: TableSetup) => { onApply(normalizeSetup(next)); onClose() }
  const yesNo = [{ value: true, label: 'Yes' }, { value: false, label: 'No' }]
  const skills = seatedSkills(draft)

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fade-in absolute inset-0 bg-black/60" onClick={onClose} aria-hidden="true" />
      <aside role="dialog" aria-modal="true" aria-label="Settings"
        className="drawer-in relative flex h-dvh w-[min(100vw,440px)] flex-col border-l border-white/15 bg-stone-950 text-sm shadow-2xl">
        <header className="shrink-0 space-y-1.5 border-b border-white/10 px-4 pb-2 pt-3 short:space-y-1 short:pt-1.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-amber-100">Settings</h2>
            <button ref={closeRef} type="button" onClick={onClose} aria-label="Close settings"
              className="min-h-10 min-w-10 rounded-full border border-white/25 bg-white/5 text-lg leading-none active:scale-95">×</button>
          </div>
          <div aria-live="polite" className="flex items-center justify-between gap-2 rounded-xl bg-white/5 px-3 py-1.5 text-xs">
            <span className="truncate text-stone-300">{active ? active.name : 'Custom rules'}</span>
            <span className="shrink-0 tabular-nums">
              House edge <b className="text-amber-200">{(edge.houseEdge * 100).toFixed(2)}%</b>
              <span className="mx-1.5 text-stone-600">·</span>
              Player RTP <b className="text-emerald-300">{(edge.playerRtp * 100).toFixed(2)}%</b>
            </span>
          </div>
          <div role="tablist" aria-label="Settings sections" className="flex gap-1 rounded-full border border-white/20 bg-white/5 p-0.5">
            {TABS.map(t => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                className={`min-h-9 flex-1 rounded-full px-2 text-xs font-semibold transition ${tab === t.id ? 'bg-amber-300 text-amber-950' : 'text-stone-300'}`}>
                {t.label}
              </button>
            ))}
          </div>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-3">
          {tab === 'presets' ? (
            <>
              <p className="text-xs text-stone-400">One tap sets every rule and starts a fresh table. Your seat and bot choices carry over.</p>
              <ul className="space-y-2">
                {CASINO_PRESETS.map(p => (
                  <li key={p.id}>
                    <button type="button" onClick={() => apply({ ...draft, rules: p.rules })}
                      className={`w-full rounded-2xl border px-3 py-2.5 text-left transition active:scale-[0.99] ${
                        active?.id === p.id ? 'border-amber-300 bg-amber-300/10' : 'border-white/15 bg-white/5'}`}>
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-stone-100">{p.name}</span>
                        {active?.id === p.id ? <span className="rounded-full bg-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-950">ACTIVE</span> : null}
                      </span>
                      <span className="mt-0.5 block text-xs text-stone-400">{p.blurb}</span>
                      <span className="mt-1 block text-[11px] tabular-nums text-stone-500">
                        House edge {(getTableEdge(p.rules).houseEdge * 100).toFixed(2)}%
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          {tab === 'rules' ? (
            <>
              <Field label="Decks">
                <Segmented label="Decks" value={rules.deckCount} onChange={deckCount => setRules({ deckCount })}
                  options={DECKS.map(d => ({ value: d, label: d === 'unlimited' ? '∞' : String(d) }))} />
              </Field>
              <Field label="Blackjack pays">
                <Segmented label="Blackjack payout" value={rules.blackjackPayout} onChange={blackjackPayout => setRules({ blackjackPayout })}
                  options={([1.5, 1.2, 1] as const).map(v => ({ value: v, label: PAYOUT_LABEL[v] }))} />
              </Field>
              <Field label="Dealer on soft 17">
                <Segmented label="Dealer soft 17" value={rules.dealerSoft17} onChange={dealerSoft17 => setRules({ dealerSoft17 })}
                  options={[{ value: 'S17', label: 'Stands (S17)' }, { value: 'H17', label: 'Hits (H17)' }]} />
              </Field>
              <Field label="Doubling">
                <Segmented label="Double rule" value={rules.doubleRule} onChange={doubleRule => setRules({ doubleRule })}
                  options={[{ value: 'any', label: 'Any two' }, { value: '9-11', label: '9–11' }, { value: '10-11', label: '10–11' }]} />
              </Field>
              <Field label="Double after split">
                <Segmented label="Double after split" value={rules.doubleAfterSplit} onChange={doubleAfterSplit => setRules({ doubleAfterSplit })} options={yesNo} />
              </Field>
              <Field label="Max splits" hint="per round, per seat">
                <Segmented label="Max splits" value={rules.maxSplits} onChange={maxSplits => setRules({ maxSplits })}
                  options={([1, 2, 3, 4] as const).map(v => ({ value: v, label: String(v) }))} />
              </Field>
              <Field label="Resplit aces">
                <Segmented label="Resplit aces" value={rules.resplitAces} onChange={resplitAces => setRules({ resplitAces })} options={yesNo} />
              </Field>
              <Field label="Hit split aces">
                <Segmented label="Hit split aces" value={rules.hitSplitAces} onChange={hitSplitAces => setRules({ hitSplitAces })} options={yesNo} />
              </Field>
              <Field label="Surrender">
                <Segmented label="Surrender" value={rules.surrender} onChange={surrender => setRules({ surrender })}
                  options={[{ value: 'none', label: 'None' }, { value: 'late', label: 'Late' }, { value: 'early', label: 'Early' }]} />
              </Field>
              <Field label="Dealer hole card">
                <Segmented label="Hole card rule" value={rules.holeCardRule} onChange={holeCardRule => setRules({ holeCardRule })}
                  options={[{ value: 'american_peek', label: 'American peek' }, { value: 'european_no_hole_card', label: 'No hole card' }]} />
              </Field>
              <Field label="Penetration" hint={unlimited ? 'not used with unlimited decks' : `${Math.round(rules.penetration * 100)}% dealt before reshuffle`}>
                <input type="range" min={50} max={90} step={5} disabled={unlimited} aria-label="Penetration"
                  value={Math.round(rules.penetration * 100)} onChange={e => setRules({ penetration: Number(e.target.value) / 100 })}
                  className="h-10 w-full accent-amber-300 disabled:opacity-40" />
              </Field>
            </>
          ) : null}

          {tab === 'table' ? (
            <>
              <Field label="Felt">
                <div role="group" aria-label="Felt theme" className="flex gap-1.5">
                  {FELT_THEMES.map(t => (
                    <button key={t} type="button" aria-pressed={theme === t} onClick={() => onTheme(t)}
                      className={`flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold ${theme === t ? 'border-amber-300 bg-amber-300/10' : 'border-white/20 bg-white/5'}`}>
                      <span className="h-3 w-3 rounded-full" style={{ background: FELTS[t].swatch }} />{FELTS[t].label}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="Bots">
                <Segmented label="Bot count" value={draft.botCount} onChange={botCount => edit({ botCount })}
                  options={Array.from({ length: MAX_BOTS + 1 }, (_, n) => ({ value: n, label: String(n) }))} />
              </Field>
              <Field label="Your seat" hint="left to right">
                <Segmented label="Your seat" value={draft.humanSeatIndex} onChange={humanSeatIndex => edit({ humanSeatIndex })}
                  options={Array.from({ length: draft.botCount + 1 }, (_, i) => ({ value: i, label: String(i + 1) }))} />
              </Field>
              <Field label="Bot skill">
                <button type="button" disabled={draft.botCount === 0} onClick={() => edit({ botSkills: randomMixSkills(Math.random) })}
                  className="mb-1 min-h-10 w-full rounded-xl border border-amber-300/60 bg-amber-300/10 text-xs font-semibold text-amber-100 transition active:scale-95 disabled:opacity-40">
                  🎲 Random Mix
                </button>
                {skills.length === 0 ? <p className="text-xs text-stone-500">No bots at the table.</p> : (
                  <ul className="space-y-2">
                    {skills.map((skill, i) => (
                      <li key={i} className="rounded-xl border border-white/10 bg-white/5 p-2">
                        <span className="mb-1 block text-[11px] text-stone-400">Seat {botSeatIndex(i, draft.humanSeatIndex) + 1}</span>
                        <Segmented label={`Seat ${botSeatIndex(i, draft.humanSeatIndex) + 1} skill`} value={skill}
                          onChange={next => edit({ botSkills: draft.botSkills.map((s, j) => (j === i ? next : s)) })}
                          options={BOT_SKILLS.map(s => ({ value: s, label: SKILL_LABEL[s] }))} />
                      </li>
                    ))}
                  </ul>
                )}
              </Field>
            </>
          ) : null}
        </div>

        <footer className="shrink-0 space-y-1.5 border-t border-white/10 bg-stone-950 px-4 py-2.5 short:py-1.5">
          <p className="text-[11px] text-stone-500 short:hidden">Applying starts a fresh shoe and round, and resets your table bankroll. Session stats are kept.</p>
          <button type="button" disabled={!dirty} onClick={() => apply(draft)}
            className="min-h-11 w-full rounded-xl bg-amber-300 text-sm font-bold text-amber-950 transition active:scale-95 disabled:bg-white/10 disabled:text-stone-500">
            {dirty ? 'Apply & start fresh table' : 'No changes to apply'}
          </button>
        </footer>
      </aside>
    </div>
  )
}
