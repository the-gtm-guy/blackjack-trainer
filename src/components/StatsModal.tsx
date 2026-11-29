import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { accuracy, formatAccuracy, formatEvLost, formatNet, netDollars } from '../ui/stats'
import type { SessionStats } from '../ui/stats'

interface Props {
  stats: SessionStats
  onReset(): void
  onClose(): void
}

function Tile({ label, value, tone = 'text-stone-100', children }: { label: string; value: string; tone?: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 px-3 py-2">
      <dt className="text-[11px] uppercase tracking-widest text-stone-400">{label}</dt>
      <dd className={`text-xl font-bold tabular-nums ${tone}`}>{value}</dd>
      {children}
    </div>
  )
}

export function StatsModal({ stats, onReset, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null)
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

  const net = netDollars(stats)
  const acc = accuracy(stats)
  const accTone = acc === null ? 'text-stone-100' : acc >= 0.9 ? 'text-emerald-300' : acc >= 0.75 ? 'text-amber-200' : 'text-rose-300'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3">
      <div className="fade-in absolute inset-0 bg-black/70" onClick={onClose} aria-hidden="true" />
      <section role="dialog" aria-modal="true" aria-label="Session stats"
        className="fade-in relative flex max-h-[calc(100dvh-1.5rem)] w-[min(100%,460px)] flex-col rounded-3xl border border-white/15 bg-stone-950 shadow-2xl">
        <header className="flex shrink-0 items-center justify-between gap-2 px-4 pb-1 pt-3">
          <h2 className="font-display text-lg font-bold text-amber-100">Session stats</h2>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close stats"
            className="min-h-10 min-w-10 rounded-full border border-white/25 bg-white/5 text-lg leading-none active:scale-95">×</button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-2">
          <dl className="grid grid-cols-2 gap-2">
            <Tile label="Hands played" value={String(stats.hands)} />
            <Tile label="Net profit / loss" value={formatNet(net)}
              tone={net > 0 ? 'text-emerald-300' : net < 0 ? 'text-rose-300' : 'text-stone-100'} />
            <Tile label="Wins" value={String(stats.wins)} tone="text-emerald-300" />
            <Tile label="Losses" value={String(stats.losses)} tone="text-rose-300" />
            <Tile label="Pushes" value={String(stats.pushes)} />
            <Tile label="Blackjacks" value={String(stats.blackjacks)} tone="text-amber-200" />
            <Tile label="Basic strategy accuracy" value={formatAccuracy(stats)} tone={accTone}>
              <span className="text-[11px] text-stone-400">{stats.optimalDecisions} of {stats.decisions} decisions optimal</span>
            </Tile>
            <Tile label="Total EV lost" value={formatEvLost(stats.evLostDollars)} tone={stats.evLostDollars > 0 ? 'text-amber-200' : 'text-stone-100'}>
              <span className="text-[11px] text-stone-400">from suboptimal moves</span>
            </Tile>
          </dl>
          <p className="mt-2 text-[11px] leading-snug text-stone-500">
            Accuracy grades each move against the best play for the cards actually visible, so it can differ slightly from a printed basic-strategy chart.
            Surrenders count as losses. Stats are tracked in both Training and Game mode, and last for this session.
          </p>
        </div>
        <footer className="flex shrink-0 gap-2 border-t border-white/10 px-4 py-3">
          <button type="button" onClick={onReset} disabled={stats.hands === 0 && stats.decisions === 0}
            className="min-h-11 flex-1 rounded-xl border border-rose-300/50 bg-rose-300/10 text-sm font-semibold text-rose-200 transition active:scale-95 disabled:opacity-40">
            Reset stats
          </button>
          <button type="button" onClick={onClose}
            className="min-h-11 flex-1 rounded-xl bg-amber-300 text-sm font-bold text-amber-950 transition active:scale-95">
            Done
          </button>
        </footer>
      </section>
    </div>
  )
}
