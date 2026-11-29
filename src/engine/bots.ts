import { currentLegalActions, declineEarlySurrender, placeBet, playAction, TICKS_PER_MINOR_UNIT } from './game'
import type { GameState } from './game'
import { evaluateHand, rankValue } from './hand'
import type { DecisionAction } from './odds'
import { evaluateDecision } from './strategy'
import type { RandomSource } from './types'

export type BotSkill = 'novice' | 'moderate' | 'experienced'
export type BotSkillPreset = BotSkill | 'random_mix'

/** Monetary settings are whole minor units (e.g. cents), not ledger ticks. */
export interface HumanSeatConfig {
  readonly kind: 'human'
  readonly seatIndex: number
  readonly name: string
  readonly startingBankroll: number
}
export interface BotSeatConfig {
  readonly kind: 'bot'
  readonly seatIndex: number
  readonly name: string
  readonly startingBankroll: number
  readonly skillLevel: BotSkill
  /** Suggested UI delay in milliseconds; the engine never sleeps. */
  readonly delayMs: number
  /** Inclusive range for each wager, in whole minor units. */
  readonly minBet: number
  readonly maxBet: number
}
export type SeatConfig = HumanSeatConfig | BotSeatConfig
export type BotConfigOptions = Partial<Omit<BotSeatConfig, 'kind' | 'seatIndex' | 'skillLevel'>> & {
  readonly skillLevel?: BotSkillPreset
}
export interface CreateSeatConfigsOptions {
  readonly botCount?: number
  /** Index in the final table, from 0 through botCount. */
  readonly humanSeatIndex?: number
  readonly human?: Partial<Omit<HumanSeatConfig, 'kind' | 'seatIndex'>>
  /** Default skill for bots without a per-bot override. */
  readonly botSkill?: BotSkillPreset
  /** Overrides in bot order (the human seat is skipped). */
  readonly bots?: readonly BotConfigOptions[]
}

const NAMES = ['Alex', 'Jordan', 'Sam', 'Morgan', 'Taylor', 'Jamie', 'Riley', 'Casey', 'Avery', 'Cameron', 'Drew', 'Quinn'] as const
const SKILLS: readonly BotSkill[] = ['novice', 'moderate', 'experienced']
// Match the input bound in game.ts, which reserves headroom for payouts and splits.
const MAX_INPUT_AMOUNT = Math.floor(Number.MAX_SAFE_INTEGER / 160)

function randomUnit(random: RandomSource): number {
  const value = random()
  if (!(value >= 0 && value < 1)) throw new RangeError('Random source must return a value in [0, 1)')
  return value
}
function wholeAmount(value: number, label: string, min = 0): number {
  if (!Number.isSafeInteger(value) || value < min || value > MAX_INPUT_AMOUNT) {
    throw new RangeError(`${label} must be a whole minor-unit amount between ${min} and ${MAX_INPUT_AMOUNT}`)
  }
  return value
}
function pickSkill(preset: BotSkillPreset, random: RandomSource): BotSkill {
  if (preset === 'random_mix') return SKILLS[Math.floor(randomUnit(random) * SKILLS.length)]!
  if (!SKILLS.includes(preset)) throw new RangeError('Invalid bot skill')
  return preset
}

/** Create one human and 0–5 bots. Pass configs.map(c => c.startingBankroll) to createGame.
 * Names are sampled without replacement for generated bot names. random_mix chooses a
 * skill independently for each bot; per-bot overrides take precedence over botSkill. */
export function createSeatConfigs(options: CreateSeatConfigsOptions, random: RandomSource): SeatConfig[] {
  const count = options.botCount ?? options.bots?.length ?? 0
  const humanIndex = options.humanSeatIndex ?? 0
  if (!Number.isInteger(count) || count < 0 || count > 5) throw new RangeError('Bot count must be 0–5')
  if (!Number.isInteger(humanIndex) || humanIndex < 0 || humanIndex > count) throw new RangeError('Invalid human seat index')
  if (options.bots && options.bots.length > count) throw new RangeError('More bot overrides than bots')
  const human: HumanSeatConfig = { kind: 'human', seatIndex: humanIndex,
    name: options.human?.name ?? 'You', startingBankroll: wholeAmount(options.human?.startingBankroll ?? 10000, 'Human bankroll') }
  const names: string[] = [...NAMES]
  const seats: SeatConfig[] = []
  let botIndex = 0
  for (let seatIndex = 0; seatIndex <= count; seatIndex++) {
    if (seatIndex === humanIndex) { seats.push(human); continue }
    const bot = options.bots?.[botIndex++] ?? {}
    const name = bot.name ?? names.splice(Math.floor(randomUnit(random) * names.length), 1)[0]!
    const delayMs = bot.delayMs ?? 700
    if (!Number.isSafeInteger(delayMs) || delayMs < 0) throw new RangeError('Bot delay must be a non-negative integer in milliseconds')
    const minBet = wholeAmount(bot.minBet ?? 10, 'Minimum bet', 1)
    const maxBet = wholeAmount(bot.maxBet ?? minBet, 'Maximum bet', 1)
    if (maxBet < minBet) throw new RangeError('Maximum bet must be at least minimum bet')
    seats.push({ kind: 'bot', seatIndex, name, skillLevel: pickSkill(bot.skillLevel ?? options.botSkill ?? 'moderate', random),
      startingBankroll: wholeAmount(bot.startingBankroll ?? 10000, 'Bot bankroll'), delayMs, minBet, maxBet })
  }
  return seats
}

/** Choose from public cards and legal actions only. 'decline' is the separate
 * early-surrender decision, not an Action accepted by playAction. Mistake rates
 * are behavioral heuristics, not claims about measured player populations. */
export function chooseBotAction(state: GameState, botConfig: BotSeatConfig, random: RandomSource): DecisionAction | null {
  if (botConfig.kind !== 'bot' || !state.turn || state.turn.seat !== botConfig.seatIndex
    || (state.phase !== 'early_surrender' && state.phase !== 'player_turn')) return null
  const legal: readonly DecisionAction[] = state.phase === 'early_surrender'
    ? [...currentLegalActions(state), 'decline'] : currentLegalActions(state)
  if (!legal.length) return null
  const skill = botConfig.skillLevel
  if (!SKILLS.includes(skill)) throw new RangeError('Invalid bot skill')
  const hand = state.seats[state.turn.seat]!.hands[state.turn.hand]!
  const score = evaluateHand(hand.cards, hand.fromSplit)
  const upcard = state.dealer[0]!
  const up = rankValue(upcard.rank)
  const has = (action: DecisionAction) => legal.includes(action)
  const chance = (p: number) => randomUnit(random) < p

  if (skill === 'novice') {
    if (state.phase === 'early_surrender') return 'decline'
    // Casual play: hit to 17, but fear of busting often leads to standing on
    // stiff hands even against a strong dealer; rare pair-of-tens splits.
    if (score.pair && rankValue(hand.cards[0]!.rank) === 10 && (up === 5 || up === 6)
      && has('split') && chance(0.2)) return 'split'
    if (score.pair && (hand.cards[0]!.rank === 'A' || hand.cards[0]!.rank === '8')
      && has('split') && chance(0.45)) return 'split'
    if (!score.soft && score.total >= 9 && score.total <= 11 && has('double') && chance(0.2)) return 'double'
    if (!score.soft && score.total >= 12 && score.total <= 16 && up >= 7 && has('stand') && chance(0.65)) return 'stand'
    return score.total < 17 && has('hit') ? 'hit' : has('stand') ? 'stand' : legal[0]!
  }

  const evaluation = evaluateDecision(state)
  const best = evaluation.bestAction
  if (!best || !has(best)) return null
  if (skill === 'experienced') return best
  // Intermediate players generally know hard totals but often forget surrender,
  // hesitate to split against a strong upcard, or misplay soft hands.
  if (best === 'surrender' && chance(0.6)) {
    return evaluation.actionEvaluations.find(move => move.action !== 'surrender' && has(move.action))?.action ?? best
  }
  if (state.phase === 'early_surrender') return best
  if (best === 'split' && score.pair && (hand.cards[0]!.rank === '8' || hand.cards[0]!.rank === 'A')
    && up >= 9 && chance(0.4)) {
    return evaluation.actionEvaluations.find(move => move.action !== 'split' && move.action !== 'surrender' && has(move.action))?.action ?? best
  }
  if (score.soft && score.total === 18 && up >= 9 && best === 'hit' && has('stand') && chance(0.5)) return 'stand'
  if (score.soft && best === 'double' && chance(0.55)) {
    return evaluation.actionEvaluations.find(move => (move.action === 'hit' || move.action === 'stand') && has(move.action))?.action ?? best
  }
  return best
}

export interface BotBetOptions {
  /** Rebuy only when the bot cannot afford one whole minor unit. Default false. */
  readonly autoRebuy?: boolean
  /** Added per rebuy, in minor units; defaults to each bot's startingBankroll. */
  readonly rebuyAmount?: number
}
export interface BotBetRecord { readonly seatIndex: number; readonly amount: number }
export interface BotRebuyRecord {
  readonly seatIndex: number
  readonly amount: number
  readonly beforeTicks: number
  readonly afterTicks: number
}
export interface BotBetResult {
  readonly state: GameState
  readonly bets: readonly BotBetRecord[]
  readonly rebuys: readonly BotRebuyRecord[]
}

/** Place bets for bots only during betting; existing bets are left alone (safe to call
 * again). A bot with less than one minor unit sits out unless autoRebuy is enabled.
 * Rebuys are explicit external deposits, returned in rebuys for ledger auditing; they
 * do not mutate the input state. Deposits are bounded to the engine's initial-bankroll
 * range and do not count as winnings. A bet may be below minBet when funds are low. */
export function placeBotBets(state: GameState, seatConfigs: readonly SeatConfig[], random: RandomSource,
  options: BotBetOptions = {}): BotBetResult {
  if (state.phase !== 'betting') throw new Error(`Expected betting; currently ${state.phase}`)
  if (options.rebuyAmount !== undefined) wholeAmount(options.rebuyAmount, 'Rebuy amount')
  let next = state
  const bets: BotBetRecord[] = []
  const rebuys: BotRebuyRecord[] = []
  const visited = new Set<number>()
  for (const config of seatConfigs) {
    if (!Number.isInteger(config.seatIndex) || config.seatIndex < 0 || config.seatIndex >= state.seats.length || visited.has(config.seatIndex)) {
      throw new RangeError('Invalid or duplicate seat configuration')
    }
    visited.add(config.seatIndex)
    if (config.kind !== 'bot') continue
    wholeAmount(config.minBet, 'Minimum bet', 1)
    wholeAmount(config.maxBet, 'Maximum bet', 1)
    if (config.maxBet < config.minBet) throw new RangeError('Maximum bet must be at least minimum bet')
    let seat = next.seats[config.seatIndex]!
    if (seat.betTicks > 0) continue
    if (seat.balanceTicks < TICKS_PER_MINOR_UNIT && options.autoRebuy) {
      const amount = wholeAmount(options.rebuyAmount ?? config.startingBankroll, 'Rebuy amount')
      const afterTicks = seat.balanceTicks + amount * TICKS_PER_MINOR_UNIT
      if (!Number.isSafeInteger(afterTicks) || afterTicks > MAX_INPUT_AMOUNT * TICKS_PER_MINOR_UNIT) {
        throw new RangeError('Rebuy exceeds the supported bankroll range')
      }
      if (amount > 0) {
        rebuys.push({ seatIndex: config.seatIndex, amount, beforeTicks: seat.balanceTicks, afterTicks })
        seat = { ...seat, balanceTicks: afterTicks }
        next = { ...next, seats: next.seats.map((old, index) => index === config.seatIndex ? seat : old) }
      }
    }
    const available = Math.floor(seat.balanceTicks / TICKS_PER_MINOR_UNIT)
    if (available < 1) continue
    const chosen = config.minBet === config.maxBet ? config.minBet
      : config.minBet + Math.floor(randomUnit(random) * (config.maxBet - config.minBet + 1))
    const amount = Math.min(chosen, available)
    next = placeBet(next, config.seatIndex, amount)
    bets.push({ seatIndex: config.seatIndex, amount })
  }
  return { state: next, bets, rebuys }
}

export interface BotTurnResult {
  readonly state: GameState
  readonly seatIndex: number
  readonly action: DecisionAction
  readonly isBot: true
}

/** Apply exactly one bot decision, or return null for human/no active decision.
 * Engine transitions may draw or automatically resolve split hands as a side effect;
 * this function does not guarantee one visual event per invocation. */
export function stepBotTurn(state: GameState, seatConfigs: readonly SeatConfig[], random: RandomSource): BotTurnResult | null {
  if (!state.turn || (state.phase !== 'early_surrender' && state.phase !== 'player_turn')) return null
  const config = seatConfigs.find(seat => seat.seatIndex === state.turn!.seat)
  if (!config || config.kind !== 'bot') return null
  const action = chooseBotAction(state, config, random)
  if (!action) return null
  const next = action === 'decline' ? declineEarlySurrender(state, random) : playAction(state, action, random)
  return { state: next, seatIndex: config.seatIndex, action, isBot: true }
}
