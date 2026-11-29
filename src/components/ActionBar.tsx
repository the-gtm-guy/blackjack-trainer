import { ChipTray } from './Chips'
import type { Action, GameState, SeatConfig } from '../engine'

const LABEL: Record<Action, string> = { hit: 'Hit', stand: 'Stand', double: 'Double', split: 'Split', surrender: 'Surrender' }
const TINT: Record<Action, string> = {
  hit: 'bg-emerald-500 text-emerald-950',
  stand: 'bg-rose-500 text-white',
  double: 'bg-amber-400 text-amber-950',
  split: 'bg-sky-400 text-sky-950',
  surrender: 'bg-stone-300 text-stone-900',
}

const btn = 'min-h-14 flex-1 rounded-2xl px-3 text-base font-bold shadow-lg transition active:scale-95 disabled:opacity-40 sm:min-w-28 sm:flex-none sm:px-6'

interface Props {
  state: GameState
  configs: readonly SeatConfig[]
  busy: boolean
  legal: readonly Action[]
  humanBet: number
  humanBalance: number
  lastBet: number
  /** Optional control placed before the action buttons (the Coach hint button in Training Mode). */
  extra?: React.ReactNode
  actions: {
    addChip(v: number): void; clearBet(): void; rebet(): void; deal(): void
    act(a: Action): void; decline(): void; next(): void; rebuy(): void
  }
}

export function ActionBar({ state, configs, busy, legal, humanBet, humanBalance, lastBet, extra, actions }: Props) {
  let body: React.ReactNode
  if (state.phase === 'betting') {
    const broke = humanBalance < 1 && humanBet < 1
    body = broke ? (
      <button type="button" className={`${btn} bg-amber-400 text-amber-950`} onClick={actions.rebuy}>Out of chips — Rebuy $1,000</button>
    ) : (
      <div className="flex w-full flex-wrap items-center justify-center gap-x-3 gap-y-1.5">
        <ChipTray balance={humanBalance} onChip={actions.addChip} />
        <div className="min-w-[72px] text-center">
          <div className="text-[10px] uppercase tracking-widest text-stone-400">Bet</div>
          <div className="text-xl font-bold tabular-nums text-amber-200">${humanBet}</div>
        </div>
        <div className="flex gap-2">
          <button type="button" className={`${btn} bg-stone-700 text-stone-100`} onClick={actions.clearBet} disabled={humanBet < 1}>Clear Bet</button>
          <button type="button" className={`${btn} bg-stone-700 text-stone-100`} onClick={actions.rebet}
            disabled={!lastBet || humanBet > 0}>Rebet{lastBet ? ` $${lastBet}` : ''}</button>
          <button type="button" className={`${btn} bg-amber-400 text-amber-950`} onClick={actions.deal} disabled={humanBet < 1}>Deal</button>
        </div>
      </div>
    )
  } else if (state.phase === 'settled') {
    body = <button type="button" className={`${btn} bg-amber-400 text-amber-950 sm:min-w-56`} onClick={actions.next} disabled={busy}>Next Round</button>
  } else if (legal.length) {
    body = (
      <div className="flex w-full items-stretch justify-center gap-2">
        {extra}
        {state.phase === 'early_surrender' ? (
          <button type="button" className={`${btn} bg-stone-600 text-white`} onClick={actions.decline}>Decline</button>
        ) : null}
        {legal.map(action => (
          <button key={action} type="button" className={`${btn} ${TINT[action]}`} onClick={() => actions.act(action)}>{LABEL[action]}</button>
        ))}
      </div>
    )
  } else {
    const who = state.turn ? configs.find(c => c.seatIndex === state.turn!.seat) : null
    const text = busy ? 'Dealing…' : state.phase === 'dealer_turn' ? 'Dealer plays…' : who ? `${who.name} is playing…` : 'Please wait…'
    body = <p className="py-4 text-sm text-stone-300" role="status" aria-live="polite">{text}</p>
  }
  return (
    <nav aria-label="Table actions" className="flex min-h-[72px] items-center justify-center border-t border-white/10 bg-black/70 px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur">
      {body}
    </nav>
  )
}
