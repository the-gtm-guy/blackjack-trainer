import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  createGame, createSeatConfigs, currentLegalActions, dealRound, declineEarlySurrender,
  nextRound, placeBet, placeBotBets, playAction, playDealer, stepBotTurn, TICKS_PER_MINOR_UNIT,
} from '../engine'
import type { Action, BotSkillPreset, GameState, Rules, SeatConfig } from '../engine'
import { nextHiddenSlot } from './slots'

export type FeltTheme = 'emerald' | 'navy' | 'burgundy'
export interface TableSetup {
  readonly botCount: number
  readonly humanSeatIndex: number
  readonly botSkill: BotSkillPreset
  readonly rules: Partial<Rules>
}
export const DEFAULT_SETUP: TableSetup = { botCount: 3, humanSeatIndex: 1, botSkill: 'random_mix', rules: {} }

const HUMAN_BANKROLL = 1000
export const REVEAL_MS = 260
const DEALER_PAUSE_MS = 900

function buildGame(setup: TableSetup) {
  const botCount = Math.min(5, Math.max(0, setup.botCount))
  const configs = createSeatConfigs({
    botCount,
    humanSeatIndex: Math.min(botCount, Math.max(0, setup.humanSeatIndex)),
    human: { name: 'You', startingBankroll: HUMAN_BANKROLL },
    botSkill: setup.botSkill,
    bots: Array.from({ length: botCount }, () => ({ startingBankroll: 1000, minBet: 10, maxBet: 50, delayMs: 700 })),
  }, Math.random)
  const state = createGame(configs.map(c => c.startingBankroll), setup.rules)
  return { configs, state }
}

export const money = (ticks: number) => {
  const units = ticks / TICKS_PER_MINOR_UNIT
  return `$${Number.isInteger(units) ? units.toLocaleString() : units.toFixed(2)}`
}

export function useGame(initial: TableSetup = DEFAULT_SETUP) {
  const [setup, setSetup] = useState(initial)
  const [{ configs, state }, setGame] = useState(() => buildGame(initial))
  const [round, setRound] = useState(0)
  const [revealed, setRevealed] = useState<{ round: number; keys: ReadonlySet<string> }>({ round: 0, keys: new Set() })
  const [lastBet, setLastBet] = useState(0)

  const humanSeat = configs.find(c => c.kind === 'human')!.seatIndex
  const setState = useCallback((next: GameState) => setGame(g => ({ ...g, state: next })), [])

  // Cards the engine has already dealt are shown one at a time; the engine itself is untouched.
  const revealedKeys = revealed.round === round ? revealed.keys : EMPTY
  const busy = useMemo(() => nextHiddenSlot(state, revealedKeys) !== null, [state, revealedKeys])
  useEffect(() => {
    const key = nextHiddenSlot(state, revealedKeys)
    if (!key) return
    const t = setTimeout(() => setRevealed(prev => {
      const base = prev.round === round ? prev.keys : EMPTY
      return { round, keys: new Set(base).add(key) }
    }), REVEAL_MS)
    return () => clearTimeout(t)
  }, [state, revealedKeys, round])

  // Balances and bets lag behind until the cards on the table have all been shown.
  const stable = useRef(state)
  useEffect(() => { if (!busy) stable.current = state }, [busy, state])
  const display = busy ? stable.current : state

  // Bot pacing: one decision per delayMs, then the dealer acts.
  useEffect(() => {
    if (busy) return
    if ((state.phase === 'player_turn' || state.phase === 'early_surrender') && state.turn) {
      const config = configs.find(c => c.seatIndex === state.turn!.seat)
      if (config?.kind !== 'bot') return
      const t = setTimeout(() => {
        const result = stepBotTurn(state, configs, Math.random)
        if (result) return setState(result.state)
        // Safety net so a table can never stall on a bot with no decision.
        setState(state.phase === 'early_surrender' ? declineEarlySurrender(state) : playAction(state, 'stand'))
      }, config.delayMs)
      return () => clearTimeout(t)
    }
    if (state.phase === 'dealer_turn') {
      const t = setTimeout(() => setState(playDealer(state)), DEALER_PAUSE_MS)
      return () => clearTimeout(t)
    }
  }, [state, busy, configs, setState])

  const humanBet = state.seats[humanSeat]!.betTicks / TICKS_PER_MINOR_UNIT
  const humanBalance = Math.floor(state.seats[humanSeat]!.balanceTicks / TICKS_PER_MINOR_UNIT)
  const canAct = !busy && state.turn?.seat === humanSeat

  const actions = {
    addChip(value: number) {
      if (state.phase !== 'betting' || value > humanBalance) return
      setState(placeBet(state, humanSeat, humanBet + value))
    },
    clearBet() { if (state.phase === 'betting') setState(placeBet(state, humanSeat, 0)) },
    rebet() {
      if (state.phase !== 'betting' || !lastBet) return
      const total = humanBet + humanBalance
      setState(placeBet(state, humanSeat, Math.min(lastBet, total)))
    },
    deal() {
      if (state.phase !== 'betting' || humanBet < 1) return
      setLastBet(humanBet)
      const withBots = placeBotBets(state, configs, Math.random, { autoRebuy: true })
      setState(dealRound(withBots.state))
    },
    act(action: Action) { if (canAct) setState(playAction(state, action)) },
    decline() { if (canAct && state.phase === 'early_surrender') setState(declineEarlySurrender(state)) },
    next() {
      if (busy || state.phase !== 'settled') return
      setRound(r => r + 1)
      setState(nextRound(state))
    },
    rebuy() {
      if (state.phase !== 'betting') return
      setState({ ...state, seats: state.seats.map((s, i) => i === humanSeat
        ? { ...s, balanceTicks: s.balanceTicks + HUMAN_BANKROLL * TICKS_PER_MINOR_UNIT } : s) })
    },
    newTable(next: TableSetup) {
      setSetup(next)
      setGame(buildGame(next))
      setRound(r => r + 1)
      setLastBet(0)
    },
  }

  return {
    state, display, round, configs: configs as readonly SeatConfig[], humanSeat, setup, revealed: revealedKeys, busy,
    legal: canAct ? currentLegalActions(state) : [],
    humanBet, humanBalance, lastBet, canAct, actions,
  }
}
const EMPTY: ReadonlySet<string> = new Set()
