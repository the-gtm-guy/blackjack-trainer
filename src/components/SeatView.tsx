import { PlayingCard } from './Card'
import { ChipStack } from './Chips'
import { evaluateHand } from '../engine'
import type { BotSkill, GameState, PlayerHand, SeatConfig } from '../engine'
import { TICKS_PER_MINOR_UNIT } from '../engine'
import { handLabel, outcomeLabel, playerKey, visiblePrefix } from '../ui/slots'
import { money } from '../ui/useGame'

const SKILL_STYLE: Record<BotSkill, string> = {
  novice: 'bg-sky-200/90 text-sky-950',
  moderate: 'bg-amber-200/90 text-amber-950',
  experienced: 'bg-emerald-200/90 text-emerald-950',
}
const SKILL_LABEL: Record<BotSkill, string> = { novice: 'Novice', moderate: 'Moderate', experienced: 'Experienced' }
const TONE: Record<'good' | 'bad' | 'neutral', string> = {
  good: 'bg-emerald-400 text-emerald-950',
  bad: 'bg-rose-500 text-white',
  neutral: 'bg-stone-200 text-stone-900',
}

export interface SeatViewProps {
  state: GameState
  /** Balances and wagers shown to the player; lags the engine while cards are being revealed. */
  display: GameState
  config: SeatConfig
  revealed: ReadonlySet<string>
  busy: boolean
  active: boolean
  compact?: boolean
}

function HandView({ hand, seat, index, revealed, settledVisible, active }:
  { hand: PlayerHand; seat: number; index: number; revealed: ReadonlySet<string>; settledVisible: boolean; active: boolean }) {
  const visible = visiblePrefix(hand.cards, i => playerKey(seat, index, i), revealed)
  const label = handLabel(visible, hand.fromSplit)
  const outcome = settledVisible && hand.settlement ? outcomeLabel(hand.settlement.outcome, hand.status) : null
  const net = hand.settlement ? hand.settlement.netTicks : 0
  const bust = visible.length > 0 && evaluateHand(visible, hand.fromSplit).bust
  return (
    <div className={`flex flex-col items-center gap-0.5 rounded-lg px-0.5 ${active ? 'bg-amber-200/10' : ''}`}>
      <div className="flex" style={{ paddingLeft: 'calc(var(--cw) * 0.42)' }}>
        {visible.map((card, i) => (
          <div key={i} style={{ marginLeft: 'calc(var(--cw) * -0.42)' }}><PlayingCard card={card} /></div>
        ))}
        {visible.length === 0 ? <div style={{ width: 'var(--cw)', aspectRatio: '5 / 7' }} /> : null}
      </div>
      <div className="flex min-h-5 items-center gap-1 text-[11px] font-semibold leading-none sm:text-xs">
        {label ? <span className={`rounded-full px-1.5 py-0.5 ${bust ? 'bg-rose-900/80 text-rose-100' : 'bg-black/55 text-amber-50'}`}>{label}</span> : null}
        {outcome ? (
          <span className={`badge-pop rounded-full px-1.5 py-0.5 ${TONE[outcome.tone]}`}>
            {outcome.text}{net !== 0 ? ` ${net > 0 ? '+' : '−'}${money(Math.abs(net))}` : ''}
          </span>
        ) : null}
      </div>
    </div>
  )
}

export function SeatView({ state, display, config, revealed, busy, active, compact = false }: SeatViewProps) {
  const seat = state.seats[config.seatIndex]!
  const shown = display.seats[config.seatIndex]!
  const settledVisible = state.phase === 'settled' && !busy
  const isHuman = config.kind === 'human'
  const sittingOut = state.phase !== 'betting' && seat.hands.length === 0
  const betUnits = (shown.hands.length ? shown.hands.reduce((sum, h) => sum + h.wagerTicks, 0) : shown.betTicks) / TICKS_PER_MINOR_UNIT

  return (
    <div className={`flex flex-col items-center gap-1 ${compact ? 'min-w-[92px]' : ''}`} data-seat={config.seatIndex}>
      <div className="flex items-start gap-1">
        {seat.hands.length === 0 || sittingOut
          ? null
          : seat.hands.map((hand, h) => (
            <HandView key={h} hand={hand} seat={config.seatIndex} index={h} revealed={revealed}
              settledVisible={settledVisible} active={active && state.turn?.hand === h} />
          ))}
      </div>
      {betUnits > 0 ? <div className="min-h-[26px]"><ChipStack amount={betUnits} size={compact ? 20 : 24} /></div> : null}
      <div className={`rounded-xl border border-white/15 bg-black/60 px-2 py-1 text-center backdrop-blur-sm ${active ? 'turn-glow' : ''} ${sittingOut ? 'opacity-55' : ''}`}
        aria-current={active ? 'true' : undefined}>
        <div className="flex items-center justify-center gap-1">
          <span className="max-w-[88px] truncate text-xs font-semibold sm:text-sm">{config.name}</span>
          {config.kind === 'bot'
            ? <span className={`rounded px-1 text-[9px] font-bold uppercase tracking-wide ${SKILL_STYLE[config.skillLevel]}`}>{SKILL_LABEL[config.skillLevel]}</span>
            : <span className="rounded bg-amber-300 px-1 text-[9px] font-bold uppercase tracking-wide text-amber-950">You</span>}
        </div>
        <div className={`text-[11px] tabular-nums sm:text-xs ${isHuman ? 'text-amber-200' : 'text-stone-300'}`}>{money(shown.balanceTicks)}</div>
      </div>
    </div>
  )
}
