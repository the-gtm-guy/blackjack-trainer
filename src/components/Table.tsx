import { PlayingCard } from './Card'
import { SeatView } from './SeatView'
import { useEffect, useId, useRef, useState } from 'react'
import type { GameState, SeatConfig } from '../engine'
import { dealerKey, feltArcText, handLabel, visiblePrefix } from '../ui/slots'
import type { FeltTheme } from '../ui/useGame'

export const FELTS: Record<FeltTheme, { label: string; felt: string; swatch: string }> = {
  emerald: { label: 'Emerald', swatch: '#14804f',
    felt: 'radial-gradient(ellipse at 50% 28%, #23996a 0%, #12704a 42%, #08442c 78%, #05301f 100%)' },
  navy: { label: 'Navy', swatch: '#1d4a85',
    felt: 'radial-gradient(ellipse at 50% 28%, #2f65ad 0%, #1a437c 42%, #0d2850 78%, #08193a 100%)' },
  burgundy: { label: 'Burgundy', swatch: '#8e2335',
    felt: 'radial-gradient(ellipse at 50% 28%, #b03247 0%, #7d1c2e 42%, #50101d 78%, #35080f 100%)' },
}

const RAIL_RADIUS = '30px 30px 50% 50% / 30px 30px 42% 42%'

function seatPosition(index: number, count: number) {
  const step = count >= 5 ? 28 : count === 4 ? 30 : 36
  const angle = (90 + ((count - 1) / 2 - index) * step) * Math.PI / 180
  return { left: `${50 + 44 * Math.cos(angle)}%`, top: `${47 + 44 * Math.sin(angle)}%` }
}

function Shoe({ state }: { state: GameState }) {
  const shoe = state.shoe
  const exposed = shoe.visible.length + shoe.discard.length
  // Public information only: derived from exposed cards, not the shoe's hidden order or contents.
  const pct = shoe.kind === 'finite' ? Math.round(100 * Math.max(0, shoe.startingSize - exposed) / shoe.startingSize) : null
  return (
    <div className="flex flex-col items-center" aria-label="Dealer shoe">
      <div className="relative h-9 w-16 sm:h-11 sm:w-20">
        <div className="absolute inset-0 rounded-md border border-black/60 bg-gradient-to-br from-stone-800 to-black shadow-lg"
          style={{ transform: 'skewX(-14deg)' }} />
        <div className="absolute right-1 top-1.5 h-5 w-9 rounded-sm bg-[#7a1426] ring-1 ring-amber-200/60 sm:h-6 sm:w-11"
          style={{ transform: 'skewX(-14deg)' }} />
      </div>
      <span className="mt-0.5 text-[9px] uppercase tracking-widest text-amber-100/70">
        Shoe{pct !== null ? ` · ${pct}%` : ' · ∞'}
      </span>
    </div>
  )
}

function DiscardTray({ state }: { state: GameState }) {
  const count = state.shoe.discard.length
  const height = Math.min(26, 4 + count / 4)
  return (
    <div className="flex flex-col items-center" aria-label="Discard tray">
      <div className="relative h-9 w-16 sm:h-11 sm:w-20">
        <div className="absolute inset-x-0 bottom-0 rounded-md border border-black/60 bg-gradient-to-b from-stone-700/60 to-stone-900/80" style={{ height: 30 }} />
        <div className="absolute bottom-1 left-2 right-2 rounded-sm bg-[#f3efe2]" style={{ height }} />
      </div>
      <span className="mt-0.5 text-[9px] uppercase tracking-widest text-amber-100/70">Discards{count ? ` · ${count}` : ''}</span>
    </div>
  )
}

function ArcText({ state, width, height }: { state: GameState; width: number; height: number }) {
  const id = useId()
  const { line1, line2 } = feltArcText(state.rules)
  if (width < 200 || height < 120) return null
  // Drawn in real pixels (no non-uniform scaling) so the lettering never distorts.
  const f1 = Math.max(8, Math.min(16, width / 70))
  const f2 = f1 * 0.72
  const path = (dy: number) => `M ${0.2 * width} ${(0.34 + dy) * height} Q ${0.5 * width} ${(0.6 + dy) * height} ${0.8 * width} ${(0.34 + dy) * height}`
  return (
    <svg width={width} height={height} className="pointer-events-none absolute inset-0" aria-hidden="true">
      <defs>
        <path id={`${id}a`} d={path(0)} />
        <path id={`${id}b`} d={path(0.075)} />
      </defs>
      <text fill="#e9d9a6" opacity="0.8" fontSize={f1} letterSpacing={f1 * 0.08} fontFamily="Georgia, serif" fontWeight="700">
        <textPath href={`#${id}a`} startOffset="50%" textAnchor="middle">{line1}</textPath>
      </text>
      <text fill="#e9d9a6" opacity="0.55" fontSize={f2} letterSpacing={f2 * 0.1} fontFamily="Georgia, serif">
        <textPath href={`#${id}b`} startOffset="50%" textAnchor="middle">{line2}</textPath>
      </text>
    </svg>
  )
}

function Dealer({ state, revealed, busy }: { state: GameState; revealed: ReadonlySet<string>; busy: boolean }) {
  const hole = state.shoe.holeCard ? 1 : 0
  const slots = state.dealer.length + hole
  const visibleCards = visiblePrefix(state.dealer, i => dealerKey(i), revealed)
  const label = busy && state.phase === 'settled' && visibleCards.length < state.dealer.length ? null : handLabel(visibleCards)
  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-[10px] font-semibold uppercase tracking-[0.25em] text-amber-100/70">Dealer</span>
      <div className="flex" style={{ paddingLeft: 'calc(var(--cw) * 0.35)' }}>
        {Array.from({ length: slots }, (_, i) => {
          if (!revealed.has(dealerKey(i))) return null
          const card = state.dealer[i]
          // The hidden hole card has no entry in state.dealer, so no face can reach the DOM.
          return <div key={i} style={{ marginLeft: 'calc(var(--cw) * -0.35)' }}><PlayingCard card={card} /></div>
        })}
        {slots === 0 ? <div style={{ width: 'var(--cw)', aspectRatio: '5 / 7' }} className="rounded border border-dashed border-amber-100/20" /> : null}
      </div>
      <div className="min-h-5">{label ? <span className="rounded-full bg-black/55 px-2 py-0.5 text-xs font-semibold">{label}</span> : null}</div>
    </div>
  )
}

interface TableProps {
  state: GameState
  display: GameState
  configs: readonly SeatConfig[]
  revealed: ReadonlySet<string>
  busy: boolean
  theme: FeltTheme
  portrait: boolean
}

export function Table({ state, display, configs, revealed, busy, theme, portrait }: TableProps) {
  const feltRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const el = feltRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const activeSeat = !busy && state.turn ? state.turn.seat : -1
  const felt = FELTS[theme].felt
  const human = configs.find(c => c.kind === 'human')!
  const bots = configs.filter(c => c.kind === 'bot')
  const seatProps = (config: SeatConfig, compact = false) => ({
    state, display, config, revealed, busy, active: activeSeat === config.seatIndex, compact,
  })

  return (
    <div className="table-root relative mx-auto h-full w-full max-w-[1200px] p-1.5 sm:p-2">
      <div className="relative h-full w-full shadow-[0_14px_40px_rgba(0,0,0,0.65)]"
        style={{ borderRadius: RAIL_RADIUS, padding: 'clamp(7px, 1.6svh, 15px)',
          background: 'linear-gradient(160deg,#7b4a26 0%,#4a2a14 38%,#6b3f20 62%,#2e180a 100%)' }}>
        <div className="h-full w-full" style={{ borderRadius: RAIL_RADIUS, padding: 3,
          background: 'linear-gradient(180deg,#1b1410,#0b0806)', boxShadow: 'inset 0 2px 5px rgba(0,0,0,0.8)' }}>
          <div ref={feltRef} className="relative h-full w-full overflow-hidden" style={{ borderRadius: RAIL_RADIUS, background: felt,
            boxShadow: 'inset 0 0 60px rgba(0,0,0,0.55)' }}>
            {portrait ? null : <ArcText state={state} width={size.width} height={size.height} />}
            <div className="absolute left-3 top-2 sm:left-8 sm:top-3"><DiscardTray state={state} /></div>
            <div className="absolute right-3 top-2 sm:right-8 sm:top-3"><Shoe state={state} /></div>

            <div className="absolute left-1/2 top-1.5 -translate-x-1/2 sm:top-3"><Dealer state={state} revealed={revealed} busy={busy} /></div>

            {portrait ? (
              <div className="absolute inset-x-0 bottom-2 top-[25%] flex flex-col justify-between">
                <div className="flex gap-2 overflow-x-auto overflow-y-hidden px-3 pb-1 [scrollbar-width:none]">
                  {bots.map(c => <SeatView key={c.seatIndex} {...seatProps(c, true)} />)}
                </div>
                <div className="flex flex-col items-center gap-1">
                  <p className="felt-note px-6 text-center font-display text-[10px] font-bold tracking-[0.18em] text-amber-100/70">{feltArcText(state.rules).line1}</p>
                  <SeatView {...seatProps(human)} />
                </div>
              </div>
            ) : (
              configs.map(config => (
                <div key={config.seatIndex} className="absolute -translate-x-1/2 -translate-y-full"
                  style={{ ...seatPosition(config.seatIndex, configs.length), width: 'clamp(100px, 16vw, 190px)' }}>
                  <SeatView {...seatProps(config)} />
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
