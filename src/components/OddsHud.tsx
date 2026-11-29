import { pct, signed } from '../ui/hud'
import type { HudData, LiveHandOdds } from '../ui/hud'

function ProbBar({ live }: { live: LiveHandOdds }) {
  const { winProb, pushProb, loseProb } = live.stand
  const segs = [
    { key: 'Win', p: winProb, cls: 'bg-emerald-500 text-emerald-950' },
    { key: 'Push', p: pushProb, cls: 'bg-stone-300 text-stone-900' },
    { key: 'Lose', p: loseProb, cls: 'bg-rose-500 text-white' },
  ]
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-[11px] text-stone-300">
        <span>If you stand on {live.soft ? 'soft ' : ''}{live.total}</span>
      </div>
      <div className="flex h-6 w-full overflow-hidden rounded-md bg-stone-800 text-[11px] font-bold" role="img"
        aria-label={`If you stand: win ${pct(winProb)}, push ${pct(pushProb)}, lose ${pct(loseProb)}`}>
        {segs.map(seg => seg.p > 0.0005 ? (
          <div key={seg.key} className={`grid min-w-0 place-items-center overflow-hidden whitespace-nowrap ${seg.cls}`}
            style={{ width: `${seg.p * 100}%` }}>{seg.p >= 0.12 ? `${seg.key} ${pct(seg.p, 0)}` : ''}</div>
        ) : null)}
      </div>
      <dl className="mt-1 grid grid-cols-4 gap-1 text-center text-[10px] text-stone-400">
        <div><dt>Win</dt><dd className="text-xs font-semibold text-emerald-300">{pct(winProb)}</dd></div>
        <div><dt>Push</dt><dd className="text-xs font-semibold text-stone-200">{pct(pushProb)}</dd></div>
        <div><dt>Lose</dt><dd className="text-xs font-semibold text-rose-300">{pct(loseProb)}</dd></div>
        <div><dt>Bust if hit</dt><dd className="text-xs font-semibold text-amber-300">{live.hitBust === null ? '—' : pct(live.hitBust)}</dd></div>
      </dl>
    </div>
  )
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg bg-white/5 px-2 py-1" title={hint}>
      <dt className="text-[10px] uppercase tracking-wider text-stone-400">{label}</dt>
      <dd className="text-sm font-semibold tabular-nums text-amber-100">{value}</dd>
    </div>
  )
}

interface BodyProps { data: HudData; showCount: boolean; onToggleCount(): void }

export function HudBody({ data, showCount, onToggleCount }: BodyProps) {
  const { shoe } = data
  const finite = Number.isFinite(shoe.cardsRemaining)
  return (
    <div className="space-y-2">
      <dl className="grid grid-cols-2 gap-1.5">
        <Stat label="House edge" value={pct(data.houseEdge, 2)} hint="Calibrated estimate for the active rules" />
        <Stat label="Player RTP" value={pct(data.playerRtp, 2)} hint="Return to player = 1 − house edge" />
        <Stat label="Cards left" value={finite ? `${shoe.cardsRemaining}` : '∞'} />
        <Stat label="Penetration" value={finite ? pct(shoe.penetrationPercent / 100, 0) : '—'} />
      </dl>
      <div className="flex items-center justify-between gap-2">
        <button type="button" role="switch" aria-checked={showCount} onClick={onToggleCount}
          className="min-h-9 rounded-full border border-white/20 px-3 text-xs font-semibold active:scale-95">
          Hi-Lo count: {showCount ? 'On' : 'Off'}
        </button>
        {showCount ? (
          <span className="text-xs tabular-nums text-stone-200" aria-live="polite">
            {shoe.runningCount === undefined ? 'n/a (unlimited shoe)'
              : <>Running <b className="text-amber-200">{signed(shoe.runningCount, 0)}</b>
                {shoe.trueCount !== undefined ? <> · True <b className="text-amber-200">{signed(shoe.trueCount, 1)}</b></> : null}</>}
          </span>
        ) : null}
      </div>
      {showCount ? <p className="text-[10px] leading-snug text-stone-500">Counted from exposed and discarded cards only.</p> : null}
      {data.live ? <ProbBar live={data.live} /> : (
        <p className="text-[11px] text-stone-500">Live hand odds appear on your turn.</p>
      )}
    </div>
  )
}

/** Desktop: docked column beside the table. */
export function HudPanel(props: BodyProps) {
  return (
    <aside aria-label="Odds HUD" className="hidden w-64 shrink-0 overflow-y-auto border-l border-white/10 bg-black/50 p-3 lg:block">
      <h2 className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-200/80">Odds HUD</h2>
      <HudBody {...props} />
    </aside>
  )
}

/** Compact: one slim line that expands into an overlay, so it never crowds the felt. */
export function HudSummary({ data, expanded, onToggle }: { data: HudData; expanded: boolean; onToggle(): void }) {
  const finite = Number.isFinite(data.shoe.cardsRemaining)
  return (
    <button type="button" onClick={onToggle} aria-expanded={expanded} aria-label="Odds HUD summary"
      className="order-last flex min-h-8 basis-full items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 text-[11px] tabular-nums landscape:order-none landscape:basis-auto">
      <span>Edge <b className="text-amber-200">{pct(data.houseEdge, 2)}</b></span>
      <span aria-hidden="true" className="text-stone-600">|</span>
      <span>Shoe <b className="text-amber-200">{finite ? pct(1 - data.shoe.penetrationPercent / 100, 0) : '∞'}</b></span>
      {data.live ? (
        <>
          <span aria-hidden="true" className="text-stone-600">|</span>
          <span className="flex items-center gap-1">
            <span className="flex h-2 w-14 overflow-hidden rounded-full bg-stone-700" aria-hidden="true">
              <span className="bg-emerald-500" style={{ width: `${data.live.stand.winProb * 100}%` }} />
              <span className="bg-stone-300" style={{ width: `${data.live.stand.pushProb * 100}%` }} />
              <span className="bg-rose-500" style={{ width: `${data.live.stand.loseProb * 100}%` }} />
            </span>
            <b className="text-emerald-300">{pct(data.live.stand.winProb, 0)}</b>
          </span>
        </>
      ) : null}
      <span aria-hidden="true" className="ml-auto text-stone-400">{expanded ? '▴' : '▾'}</span>
    </button>
  )
}
