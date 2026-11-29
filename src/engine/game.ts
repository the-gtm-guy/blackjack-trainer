import { evaluateHand, legalActions, rankValue } from './hand'
import { createRules } from './rules'
import { createShoe, drawCard, prepareNextShoe, revealHoleCard, ShoeExhaustedError } from './shoe'
import type { Shoe } from './shoe'
import type { Action, Card, Hand, RandomSource, Rules } from './types'

/** Ledger amounts use integer ticks. One input minor unit equals ten ticks. */
export const TICKS_PER_MINOR_UNIT = 10
const MAX_INPUT_AMOUNT = Math.floor(Number.MAX_SAFE_INTEGER / 160)
export type Phase = 'betting' | 'early_surrender' | 'player_turn' | 'dealer_turn' | 'settled'
export type Outcome = 'win' | 'blackjack' | 'push' | 'loss' | 'surrender' | 'void'
export interface Settlement {
  readonly outcome: Outcome
  readonly returnedTicks: number
  readonly netTicks: number
}
export interface PlayerHand extends Hand {
  readonly wagerTicks: number
  readonly surrender: 'early' | 'late' | null
  readonly settlement: Settlement | null
}
export interface Seat {
  readonly balanceTicks: number
  readonly betTicks: number
  readonly hands: readonly PlayerHand[]
  readonly splitsUsed: number
}
export interface Turn { readonly seat: number; readonly hand: number }
export interface GameState {
  readonly rules: Rules
  readonly shoe: Shoe
  readonly phase: Phase
  readonly seats: readonly Seat[]
  /** Public dealer cards only; the hidden American hole card lives in the shoe until revealed. */
  readonly dealer: readonly Card[]
  readonly peek: 'not_applicable' | 'pending' | 'clear' | 'blackjack'
  readonly turn: Turn | null
  readonly voidReason: 'shoe_exhausted' | null
}

function inputTicks(amount: number): number {
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > MAX_INPUT_AMOUNT) {
    throw new RangeError('Amounts must be non-negative whole minor units within the supported range')
  }
  return amount * TICKS_PER_MINOR_UNIT
}

export function createGame(bankrolls: readonly number[], overrides: Partial<Rules> = {},
  random: RandomSource = Math.random): GameState {
  if (bankrolls.length < 1 || bankrolls.length > 6) throw new RangeError('Seat count must be 1–6')
  const rules = createRules(overrides)
  const seats = Array.from(bankrolls, amount => ({ balanceTicks: inputTicks(amount), betTicks: 0, hands: [], splitsUsed: 0 }))
  return { rules, seats, shoe: createShoe(rules, random), phase: 'betting', dealer: [],
    peek: 'not_applicable', turn: null, voidReason: null }
}

function seatAt(state: GameState, index: number): Seat {
  const seat = state.seats[index]
  if (!Number.isInteger(index) || !seat) throw new RangeError('Invalid seat index')
  return seat
}
function setSeat(state: GameState, index: number, seat: Seat): GameState {
  return { ...state, seats: state.seats.map((old, i) => i === index ? seat : old) }
}
function setHand(state: GameState, turn: Turn, hand: PlayerHand): GameState {
  const seat = seatAt(state, turn.seat)
  return setSeat(state, turn.seat, { ...seat, hands: seat.hands.map((old, i) => i === turn.hand ? hand : old) })
}
function requirePhase(state: GameState, phase: Phase) {
  if (state.phase !== phase) throw new Error(`Expected ${phase}; currently ${state.phase}`)
}
function newHand(wagerTicks: number, cards: readonly Card[] = [], fromSplit = false, splitAces = false): PlayerHand {
  return { wagerTicks, cards, fromSplit, splitAces, status: 'playing', decisions: 0, surrender: null, settlement: null }
}
function take(state: GameState, random: RandomSource, visibility: 'visible' | 'hole' = 'visible') {
  try {
    const { card, shoe } = drawCard(state.shoe, visibility, random)
    return { card, state: { ...state, shoe } }
  } catch (error) {
    if (error instanceof ShoeExhaustedError) return null
    throw error
  }
}
function revealDealer(state: GameState): GameState {
  const hole = state.shoe.holeCard
  return hole ? { ...state, dealer: [...state.dealer, hole], shoe: revealHoleCard(state.shoe) } : state
}

/** Replace a seat's bet; zero cancels it. Seats with no bet sit out. */
export function placeBet(state: GameState, seatIndex: number, amount: number): GameState {
  requirePhase(state, 'betting')
  const seat = seatAt(state, seatIndex)
  const wager = inputTicks(amount)
  const available = seat.balanceTicks + seat.betTicks
  if (wager > available) throw new RangeError('Insufficient balance for bet')
  return setSeat(state, seatIndex, { ...seat, balanceTicks: available - wager, betTicks: wager })
}

export function dealRound(state: GameState, random: RandomSource = Math.random): GameState {
  requirePhase(state, 'betting')
  if (!state.seats.some(seat => seat.betTicks > 0)) throw new Error('At least one bet is required')
  let next: GameState = { ...state, seats: state.seats.map(seat => seat.betTicks > 0
    ? { ...seat, hands: [newHand(seat.betTicks)] } : seat) }
  for (const pass of [0, 1]) {
    for (let seat = 0; seat < next.seats.length; seat++) {
      const hand = next.seats[seat]?.hands[0]
      if (!hand) continue
      const draw = take(next, random)
      if (!draw) return voidRound(next)
      next = setHand(draw.state, { seat, hand: 0 }, { ...hand, cards: [...hand.cards, draw.card] })
    }
    if (pass === 0 || next.rules.holeCardRule === 'american_peek') {
      const draw = take(next, random, pass === 0 ? 'visible' : 'hole')
      if (!draw) return voidRound(next)
      next = pass === 0 ? { ...draw.state, dealer: [draw.card] } : draw.state
    }
  }
  const upcard = next.dealer[0]!
  if (next.rules.holeCardRule === 'american_peek' && rankValue(upcard.rank) >= 10) {
    next = { ...next, peek: 'pending' }
  }
  return next.rules.surrender === 'early' ? offerEarly(next, 0, random) : afterEarly(next, random)
}

function offerEarly(state: GameState, fromSeat: number, random: RandomSource): GameState {
  for (let seat = fromSeat; seat < state.seats.length; seat++) {
    const turn = { seat, hand: 0 }
    const hand = state.seats[seat]?.hands[0]
    if (hand && legalActions(hand, state.rules, 0, { surrenderWindow: 'early' }).length) {
      return { ...state, phase: 'early_surrender', turn }
    }
  }
  return afterEarly(state, random)
}

export function declineEarlySurrender(state: GameState, random: RandomSource = Math.random): GameState {
  requirePhase(state, 'early_surrender')
  return offerEarly(state, state.turn!.seat + 1, random)
}

function afterEarly(state: GameState, random: RandomSource): GameState {
  if (state.peek === 'pending') {
    if (evaluateHand([...state.dealer, state.shoe.holeCard!]).natural) {
      return settleRound(revealDealer({ ...state, peek: 'blackjack' }))
    }
    state = { ...state, peek: 'clear' }
  }
  return advanceTurn(state, 0, 0, random)
}

function advanceTurn(initial: GameState, fromSeat: number, fromHand: number, random: RandomSource): GameState {
  let state = initial
  for (let s = fromSeat; s < state.seats.length; s++) {
    for (let h = s === fromSeat ? fromHand : 0; h < state.seats[s]!.hands.length; h++) {
      const turn = { seat: s, hand: h }
      let hand = state.seats[s]!.hands[h]!
      if (hand.status !== 'playing') continue
      if (hand.cards.length === 1) {
        const draw = take(state, random)
        if (!draw) return voidRound(state)
        hand = { ...hand, cards: [...hand.cards, draw.card] }
        state = setHand(draw.state, turn, hand)
      }
      const score = evaluateHand(hand.cards, hand.fromSplit)
      if (score.total === 21) {
        state = setHand(state, turn, { ...hand, status: 'stood' })
        continue
      }
      const actions = legalActions(hand, state.rules, state.seats[s]!.splitsUsed,
        { canMatchWager: state.seats[s]!.balanceTicks >= hand.wagerTicks })
      if (actions.length === 1 && actions[0] === 'stand') {
        state = setHand(state, turn, { ...hand, status: 'stood' })
        continue
      }
      return { ...state, phase: 'player_turn', turn }
    }
  }
  return { ...state, phase: 'dealer_turn', turn: null }
}

export function currentLegalActions(state: GameState): readonly Action[] {
  if ((state.phase !== 'player_turn' && state.phase !== 'early_surrender') || !state.turn) return []
  const seat = state.seats[state.turn.seat]!
  const hand = seat.hands[state.turn.hand]!
  return legalActions(hand, state.rules, seat.splitsUsed, {
    canMatchWager: seat.balanceTicks >= hand.wagerTicks,
    surrenderWindow: state.phase === 'early_surrender' ? 'early' : 'late',
  })
}

export function playAction(state: GameState, action: Action, random: RandomSource = Math.random): GameState {
  if (!state.turn || !currentLegalActions(state).includes(action)) throw new Error(`Illegal action: ${action}`)
  const turn = state.turn
  const seat = state.seats[turn.seat]!
  const hand = seat.hands[turn.hand]!
  const advance = (next: GameState) => advanceTurn(next, turn.seat, turn.hand + 1, random)
  if (action === 'surrender') {
    const early = state.phase === 'early_surrender'
    const next = setHand(state, turn, { ...hand, status: 'surrendered', decisions: hand.decisions + 1,
      surrender: early ? 'early' : 'late' })
    return early ? offerEarly(next, turn.seat + 1, random) : advance(next)
  }
  if (action === 'stand') {
    return advance(setHand(state, turn, { ...hand, status: 'stood', decisions: hand.decisions + 1 }))
  }
  if (action === 'split') {
    const [first, second] = hand.cards
    const splitAces = first!.rank === 'A'
    const hands = [...seat.hands.slice(0, turn.hand), newHand(hand.wagerTicks, [first!], true, splitAces),
      newHand(hand.wagerTicks, [second!], true, splitAces), ...seat.hands.slice(turn.hand + 1)]
    const next = setSeat(state, turn.seat, { ...seat, hands, splitsUsed: seat.splitsUsed + 1,
      balanceTicks: seat.balanceTicks - hand.wagerTicks })
    return advanceTurn(next, turn.seat, turn.hand, random)
  }
  const doubled = action === 'double'
  const draw = take(state, random)
  if (!draw) return voidRound(state)
  const cards = [...hand.cards, draw.card]
  const score = evaluateHand(cards, hand.fromSplit)
  const status = score.bust ? 'bust' : doubled || score.total === 21 ? 'stood' : 'playing'
  let next = doubled ? setSeat(draw.state, turn.seat, { ...seat, balanceTicks: seat.balanceTicks - hand.wagerTicks }) : draw.state
  next = setHand(next, turn, { ...hand, status, cards, decisions: hand.decisions + 1,
    wagerTicks: hand.wagerTicks * (doubled ? 2 : 1) })
  return status === 'playing' ? next : advance(next)
}

export function dealerShouldHit(cards: readonly Card[], rules: Rules): boolean {
  const { total, soft } = evaluateHand(cards)
  return total < 17 || (total === 17 && soft && rules.dealerSoft17 === 'H17')
}

export function playDealer(state: GameState, random: RandomSource = Math.random): GameState {
  requirePhase(state, 'dealer_turn')
  let next = revealDealer(state)
  const hands = state.seats.flatMap(seat => seat.hands)
  const needsDealerNaturalCheck = hands.some(hand => hand.status !== 'bust' && hand.surrender !== 'early')
  if (next.dealer.length === 1 && needsDealerNaturalCheck) {
    const draw = take(next, random)
    if (!draw) return voidRound(next)
    next = { ...draw.state, dealer: [...next.dealer, draw.card] }
  }
  const needsDealerTotal = hands.some(hand => hand.status === 'stood' && !evaluateHand(hand.cards, hand.fromSplit).natural)
  if (needsDealerTotal && !evaluateHand(next.dealer).natural) {
    while (dealerShouldHit(next.dealer, next.rules)) {
      const draw = take(next, random)
      if (!draw) return voidRound(next)
      next = { ...draw.state, dealer: [...next.dealer, draw.card] }
    }
  }
  return settleRound(next)
}

function settleRound(state: GameState, voided = false): GameState {
  const dealer = evaluateHand(state.dealer)
  const seats = state.seats.map(seat => {
    let balanceTicks = seat.balanceTicks
    const hands = seat.hands.map(hand => {
      const score = evaluateHand(hand.cards, hand.fromSplit)
      const wager = hand.wagerTicks
      let outcome: Outcome
      let returnedTicks: number
      if (voided) [outcome, returnedTicks] = ['void', wager]
      else if (hand.surrender === 'early') [outcome, returnedTicks] = ['surrender', wager / 2]
      else if (dealer.natural) [outcome, returnedTicks] = score.natural ? ['push', wager] : ['loss', 0]
      else if (hand.surrender === 'late') [outcome, returnedTicks] = ['surrender', wager / 2]
      else if (score.bust) [outcome, returnedTicks] = ['loss', 0]
      else if (score.natural) {
        const grossTenths = state.rules.blackjackPayout === 1.5 ? 25 : state.rules.blackjackPayout === 1.2 ? 22 : 20
        ;[outcome, returnedTicks] = ['blackjack', (wager / TICKS_PER_MINOR_UNIT) * grossTenths]
      } else if (dealer.bust || score.total > dealer.total) [outcome, returnedTicks] = ['win', wager * 2]
      else if (score.total === dealer.total) [outcome, returnedTicks] = ['push', wager]
      else [outcome, returnedTicks] = ['loss', 0]
      balanceTicks += returnedTicks
      return { ...hand, settlement: { outcome, returnedTicks, netTicks: returnedTicks - wager } }
    })
    if (!Number.isSafeInteger(balanceTicks)) throw new RangeError('Bankroll exceeds the exact ledger range')
    return { ...seat, hands, balanceTicks }
  })
  return { ...state, phase: 'settled', turn: null, seats, voidReason: voided ? 'shoe_exhausted' : null }
}

function voidRound(state: GameState): GameState {
  return settleRound(revealDealer(state), true)
}

export function nextRound(state: GameState, random: RandomSource = Math.random): GameState {
  requirePhase(state, 'settled')
  return { ...state, shoe: prepareNextShoe(state.shoe, state.rules, random), phase: 'betting',
    seats: state.seats.map(seat => ({ ...seat, betTicks: 0, hands: [], splitsUsed: 0 })),
    dealer: [], peek: 'not_applicable', turn: null, voidReason: null }
}
