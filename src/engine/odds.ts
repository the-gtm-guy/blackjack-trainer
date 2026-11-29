import { currentLegalActions } from './game'
import type { GameState } from './game'
import { evaluateHand, legalActions, rankValue } from './hand'
import { getVisibleRemainingCounts } from './shoe'
import type { VisibleShoeStats } from './shoe'
import type { Action, Card, Hand, Rules } from './types'

export { getVisibleRemainingCounts } from './shoe'
export type DecisionAction = Action | 'decline'
export interface ActionOdds {
  readonly ev: number
  readonly winProb: number
  readonly pushProb: number
  readonly loseProb: number
  /** Probability that the focal hand busts on this draw or an optimal hit continuation. */
  readonly bustProb: number
  /** A modeled finite line approximates some future draws with replacement. */
  readonly method: 'exact' | 'composition_model'
}
export interface ActionEvaluation extends ActionOdds { readonly action: DecisionAction }
export interface OddsOptions {
  /** Fast mode is exact on small unseen pools; exact mode can be substantially slower. */
  readonly finiteMode?: 'fast' | 'exact'
  /** Maximum memo states for an explicit exact search before it throws. */
  readonly maxExactStates?: number
}
export interface OddsInput {
  readonly hand: Hand
  readonly dealerUpcard: Card
  readonly remaining: Pick<VisibleShoeStats, 'counts'>
  readonly rules: Rules
  /** Published result of a peek, not the identity of a hidden card. */
  readonly peekCleared?: boolean
  readonly splitsUsed?: number
  /** Additional intact original stakes available for doubles and splits. */
  readonly extraWagers?: number
  readonly surrenderWindow?: 'early' | 'late' | 'closed'
}

// Group ranks by value: A at index 0; 2–9 at 1–8; 10/J/Q/K at 9.
const VALUES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const
const FULL = [1, 1, 1, 1, 1, 1, 1, 1, 1, 4] as const
const POWERS = VALUES.map((_, i) => 32 ** i)
const BUST = 0, NATURAL = 1, VOID = 7
const DEALER_STATES = 8
const EPSILON = 1e-12
const total = (hard: number, ace: boolean) => hard + (ace && hard <= 11 ? 10 : 0)
const value = ({ rank }: Card) => rank === 'A' ? 1 : rankValue(rank)
const sum = (counts: readonly number[]) => counts.reduce((a, b) => a + b, 0)
const unitDealer = (index: number) => Array.from({ length: DEALER_STATES }, (_, i) => i === index ? 1 : 0)
const TERMINALS = Array.from({ length: DEALER_STATES }, (_, i) => unitDealer(i))
const mix = (into: number[], from: readonly number[], weight: number) => {
  for (let i = 0; i < into.length; i++) into[i] = into[i]! + from[i]! * weight
}

type Model = { counts: readonly number[] | null; up: number; blocked: number; hitSoft17: boolean; american: boolean }
function modelFor(input: OddsInput): Model {
  const counts = input.rules.deckCount === 'unlimited' ? null : input.remaining.counts
  if (input.rules.deckCount !== 'unlimited' && !counts) throw new Error('Finite odds require public rank counts')
  const up = value(input.dealerUpcard)
  const american = input.rules.holeCardRule === 'american_peek'
  return { counts: counts ? [counts.A, counts['2'], counts['3'], counts['4'], counts['5'], counts['6'], counts['7'],
    counts['8'], counts['9'], counts['10'] + counts.J + counts.Q + counts.K] : null, up, american,
    blocked: american && input.peekCleared ? up === 1 ? 10 : up === 10 ? 1 : 0 : 0,
    hitSoft17: input.rules.dealerSoft17 === 'H17' }
}

/** Player draw marginal: integrate out a reserved American hole card (with public peek conditioning). */
function drawWeights(model: Model): number[] {
  if (!model.counts) return FULL.map(n => n / 13)
  const n = sum(model.counts)
  if (!model.american) return model.counts.map(c => n ? c / n : 0)
  const eligible = n - (model.counts[model.blocked - 1] ?? 0)
  return model.counts.map((c, i) => n > 1 && eligible > 0
    ? c * (eligible - Number(i + 1 !== model.blocked)) / (eligible * (n - 1)) : 0)
}
function remove(model: Model, i: number): Model {
  return model.counts ? { ...model, counts: model.counts.map((n, j) => n - Number(i === j)) } : model
}

// The exact dealer DP merges rank permutations that reach the same composition and hand state.
const dealerCache = new Map<string, readonly number[]>()
function dealerDistribution(model: Model): readonly number[] {
  const key = `${model.up}/${model.blocked}/${+model.hitSoft17}/${model.counts?.join(',') ?? '*'}`
  const cached = dealerCache.get(key)
  if (cached) return cached
  const finite = model.counts !== null
  const counts = [...(model.counts ?? FULL)]
  const n = sum(counts)
  const memo: (Map<number, readonly number[]> | undefined)[] = []
  function finish(hard: number, hasAce: boolean, left: number, removed: number): readonly number[] {
    const score = total(hard, hasAce)
    if (score > 21) return TERMINALS[BUST]!
    if (score >= 17 && !(score === 17 && hasAce && hard === 7 && model.hitSoft17)) return TERMINALS[score - 15]!
    if (!left) return TERMINALS[VOID]!
    const iState = hard * 2 + Number(hasAce)
    const cache = memo[iState] ??= new Map()
    const cached = cache.get(removed)
    if (cached) return cached
    const result = Array<number>(DEALER_STATES).fill(0)
    for (let i = 0; i < 10; i++) {
      const count = counts[i]!
      if (!count) continue
      if (finite) counts[i] = count - 1
      const distribution = finish(hard + i + 1, hasAce || i === 0, finite ? left - 1 : left,
        finite ? removed + POWERS[i]! : 0)
      mix(result, distribution, count / left)
      if (finite) counts[i] = count
    }
    cache.set(removed, result)
    return result
  }

  const eligible = n - (counts[model.blocked - 1] ?? 0)
  const distribution = Array<number>(DEALER_STATES).fill(0)
  if (!eligible) distribution[VOID] = 1
  else for (let i = 0; i < 10; i++) {
    const count = counts[i]!
    if (i + 1 === model.blocked || !count) continue
    if ((model.up === 1 && i === 9) || (model.up === 10 && i === 0)) {
      distribution[NATURAL] = distribution[NATURAL]! + count / eligible
    } else {
      if (finite) counts[i] = count - 1
      mix(distribution, finish(model.up + i + 1, model.up === 1 || i === 0, finite ? n - 1 : n,
        finite ? POWERS[i]! : 0), count / eligible)
      if (finite) counts[i] = count
    }
  }
  if (dealerCache.size >= 512) dealerCache.delete(dealerCache.keys().next().value!)
  dealerCache.set(key, distribution)
  return distribution
}

function standingNet(score: number, dealer: number) {
  if (dealer === VOID) return 0
  if (score > 21) return -1
  if (dealer === NATURAL) return -1
  if (dealer === BUST || score > dealer + 15) return 1
  return score === dealer + 15 ? 0 : -1
}

type Totals = [ev: number, win: number, push: number, loss: number, bust: number]
const empty = (): Totals => [0, 0, 0, 0, 0]
function add(result: Totals, weight: number, net: number, bust = false) {
  result[0] += weight * net
  result[net > 0 ? 1 : net === 0 ? 2 : 3] += weight
  if (bust) result[4] += weight
}
function report(o: Totals, method: ActionOdds['method']): ActionOdds {
  return { ev: o[0], winProb: o[1], pushProb: o[2], loseProb: o[3], bustProb: o[4], method }
}
function settled(score: number, dealer: readonly number[], multiplier = 1): Totals {
  const result = empty()
  // Bust resolves without a dealer draw, including in ENHC.
  if (score > 21) add(result, 1, -multiplier, true)
  else for (let i = 0; i < DEALER_STATES; i++) add(result, dealer[i]!, multiplier * standingNet(score, i))
  return result
}

/** Evaluate a terminal stand, including a natural, even if no action is offered in GameState. */
export function evaluateStandingHand(input: OddsInput): ActionOdds {
  const model = modelFor(input)
  const score = evaluateHand(input.hand.cards, input.hand.fromSplit)
  if (!score.natural) return report(settled(score.total, dealerDistribution(model)), 'exact')
  const { natural, missing } = secondCard(model)
  const result = empty()
  add(result, natural + missing, 0)
  add(result, 1 - natural - missing, input.rules.blackjackPayout)
  return report(result, 'exact')
}

// Player terminal mass: ordinary totals 4–21 and bust at 22. Policy never sees a specific dealer outcome.
type Line = { readonly ev: number; readonly end: readonly number[]; readonly usedModel: boolean }
const END = Array.from({ length: 23 }, (_, n) => Array.from({ length: 23 }, (_, i) => i === n ? 1 : 0))
function playerDP(weights: readonly number[], dealer: readonly number[]) {
  const standReturns = END.map((_, score) => {
    if (score === 22) return -1
    let ev = 0
    for (let d = 0; d < DEALER_STATES; d++) ev += standingNet(score, d) * dealer[d]!
    return ev
  })
  const memo = new Map<number, Line>()
  const stand = (score: number): Line => ({ ev: standReturns[score]!, end: END[score]!, usedModel: false })
  function choose(hard: number, ace: boolean): Line {
    const score = Math.min(22, total(hard, ace))
    if (score >= 21) return stand(score)
    const key = hard * 2 + Number(ace)
    const cached = memo.get(key)
    if (cached) return cached
    const hit = forcedHit(hard, ace)
    const best = hit.ev > standReturns[score]! + EPSILON ? hit : stand(score)
    memo.set(key, best)
    return best
  }
  function forcedHit(hard: number, ace: boolean, oneOnly = false): Line {
    const end = Array<number>(23).fill(0)
    let ev = 0, mass = 0
    for (let i = 0; i < 10; i++) {
      const p = weights[i]!
      if (!p) continue
      const nextHard = hard + i + 1
      const nextAce = ace || i === 0
      const branch = oneOnly ? stand(Math.min(22, total(nextHard, nextAce))) : choose(nextHard, nextAce)
      ev += p * branch.ev
      mass += p
      mix(end, branch.end, p)
    }
    return mass ? { ev, end, usedModel: true } : { ev: -Infinity, end, usedModel: true }
  }
  return { stand, choose, forcedHit }
}

function evaluateDraw(model: Model, hard: number, ace: boolean, doubled: boolean) {
  const result = empty()
  let draws = 0
  let usedModel = false
  drawWeights(model).forEach((p, i) => {
    if (!p) return
    draws += p
    const after = remove(model, i)
    const nextHard = hard + i + 1
    const nextAce = ace || i === 0
    const score = total(nextHard, nextAce)
    if (score > 21) return add(result, p, doubled ? -2 : -1, true)
    const dealer = dealerDistribution(after)
    if (doubled || score === 21) return mix(result, settled(score, dealer, doubled ? 2 : 1), p)
    const continuation = playerDP(drawWeights(after), dealer).choose(nextHard, nextAce)
    usedModel ||= continuation.usedModel && model.counts !== null
    for (let end = 0; end <= 22; end++) {
      const likelihood = continuation.end[end]!
      if (likelihood) mix(result, settled(end, dealer), p * likelihood)
    }
  })
  if (!draws) add(result, 1, 0) // No player card available: round voids before extra stake is charged.
  return report(result, usedModel ? 'composition_model' : 'exact')
}

/** Split decisions use a shared dealer result and track the seat-wide budget across new hands. */
function evaluateSplit(input: OddsInput, model: Model, pair: number): ActionOdds {
  const weights = drawWeights(model)
  if (!sum(weights)) { const result = empty(); add(result, 1, 0); return report(result, 'exact') }
  const dealer = dealerDistribution(model)
  const dp = playerDP(weights, dealer)
  const restricted = pair === 1 && !input.rules.hitSplitAces
  const maxResplits = Math.max(0, input.rules.maxSplits - (input.splitsUsed ?? 0) - 1)
  const maxBudget = Math.min(input.extraWagers ?? 20, 2 * input.rules.maxSplits + 1) - 1
  const choices = weights.map((_, i) => {
    const hard = pair + i + 1
    const ace = pair === 1 || i === 0
    const score = total(hard, ace)
    const regular = restricted ? dp.stand(score) : dp.choose(hard, ace)
    const rule = input.rules.doubleRule
    const canDouble = !restricted && score < 21 && input.rules.doubleAfterSplit
      && (rule === 'any' || (score <= 11 && score >= (rule === '9-11' ? 9 : 10)))
    return { regular, doubled: canDouble ? dp.forcedHit(hard, ace, true) : null,
      canResplit: i + 1 === pair && (pair !== 1 || input.rules.resplitAces) }
  })
  type Choice = { line: Line; multiplier: number } | 'split'
  type Policy = { ev: number; branches: readonly Choice[] }
  const policyMemo = new Map<string, Policy>()
  function policy(pending: number, resplits: number, budget: number): Policy {
    if (!pending) return { ev: 0, branches: [] }
    const key = `${pending}/${resplits}/${budget}`
    const cached = policyMemo.get(key)
    if (cached) return cached
    let ev = 0
    const branches = choices.map(({ regular, doubled, canResplit }, i): Choice => {
      if (!weights[i]) return { line: regular, multiplier: 1 }
      let bestEv = regular.ev + policy(pending - 1, resplits, budget).ev
      let best: Choice = { line: regular, multiplier: 1 }
      if (budget > 0 && doubled) {
        const alternative = 2 * doubled.ev + policy(pending - 1, resplits, budget - 1).ev
        if (alternative > bestEv + EPSILON) { bestEv = alternative; best = { line: doubled, multiplier: 2 } }
      }
      if (budget > 0 && resplits > 0 && canResplit) {
        const alternative = policy(pending + 1, resplits - 1, budget - 1).ev
        if (alternative > bestEv + EPSILON) { bestEv = alternative; best = 'split' }
      }
      ev += weights[i]! * bestEv
      return best
    })
    const result = { ev, branches }
    policyMemo.set(key, result)
    return result
  }

  // Classify split results by aggregate net profit, not by summing per-hand win rates.
  const result = empty()
  for (let d = 0; d < DEALER_STATES; d++) {
    const dealerP = dealer[d]!
    if (!dealerP) continue
    const memo = new Map<string, readonly number[]>()
    const offset = 2 * (input.rules.maxSplits + 1)
    function profits(pending: number, resplits: number, budget: number): readonly number[] {
      const key = `${pending}/${resplits}/${budget}`
      const cached = memo.get(key)
      if (cached) return cached
      const dist = Array<number>(2 * offset + 1).fill(0)
      if (!pending) dist[offset] = 1
      else policy(pending, resplits, budget).branches.forEach((choice, i) => {
        const p = weights[i]!
        if (!p) return
        if (choice === 'split') return mix(dist, profits(pending + 1, resplits - 1, budget - 1), p)
        const next = profits(pending - 1, resplits, budget - (choice.multiplier - 1))
        const perHand = [0, 0, 0]
        choice.line.end.forEach((mass, score) => {
          if (mass) {
            const net = d === VOID ? 0 : standingNet(score, d)
            perHand[net + 1] = perHand[net + 1]! + mass
          }
        })
        perHand.forEach((mass, net) => {
          if (!mass) return
          next.forEach((following, j) => {
            if (following) {
              const k = j + (net - 1) * choice.multiplier
              dist[k] = dist[k]! + p * mass * following
            }
          })
        })
      })
      memo.set(key, dist)
      return dist
    }
    profits(2, maxResplits, maxBudget).forEach((p, i) => { if (p) add(result, dealerP * p, i - offset) })
  }
  return report(result, model.counts ? 'composition_model' : 'exact')
}

/** Distribution of just the dealer's second card, without drawing out the dealer hand. */
function secondCard(model: Model): { natural: number; missing: number } {
  const counts = model.counts ?? FULL
  const eligible = sum(counts) - (counts[model.blocked - 1] ?? 0)
  if (!eligible) return { natural: 0, missing: 1 }
  const naturalValue = model.up === 1 ? 10 : model.up === 10 ? 1 : 0
  return { natural: naturalValue === model.blocked ? 0 : (counts[naturalValue - 1] ?? 0) / eligible, missing: 0 }
}

const SMALL_POOL = 8
function evaluateCore(input: OddsInput, actions: readonly Action[], options: OddsOptions): ActionEvaluation[] {
  const model = modelFor(input)
  const score = evaluateHand(input.hand.cards, input.hand.fromSplit)
  const ace = input.hand.cards.some(card => card.rank === 'A')
  const finiteExact = model.counts && (options.finiteMode === 'exact' || sum(model.counts) <= SMALL_POOL)
  const maxStates = options.maxExactStates ?? 50_000
  if (!Number.isSafeInteger(maxStates) || maxStates < 1) throw new RangeError('Expected a positive exact-state budget')
  return actions.map(action => {
    let odds: ActionOdds
    if (action === 'stand') odds = evaluateStandingHand(input)
    else if (action === 'hit' && finiteExact) odds = exactFinite(input, model, 'hit', maxStates)
    else if (action === 'hit' || action === 'double') odds = evaluateDraw(model, score.hardTotal, ace, action === 'double')
    else if (action === 'split') odds = finiteExact ? exactFinite(input, model, 'split', maxStates)
      : evaluateSplit(input, model, value(input.hand.cards[0]!))
    else {
      const result = empty()
      const check = input.surrenderWindow !== 'early' && !model.american
        ? secondCard(model) : { natural: 0, missing: 0 }
      add(result, check.natural, -1)
      add(result, check.missing, 0)
      add(result, 1 - check.natural - check.missing, -0.5)
      odds = report(result, 'exact')
    }
    return { action, ...odds }
  })
}

function evaluateInput(input: OddsInput, options: OddsOptions, actions?: readonly Action[]): ActionEvaluation[] {
  const legal = actions ?? legalActions(input.hand, input.rules, input.splitsUsed ?? 0, {
    canMatchWager: (input.extraWagers ?? Infinity) >= 1, surrenderWindow: input.surrenderWindow,
  })
  const results = evaluateCore(input, legal, options)
  if (input.surrenderWindow === 'early' && legal.includes('surrender')) {
    const model = modelFor(input)
    const peekPending = model.american && !input.peekCleared && (model.up === 1 || model.up === 10)
    const check = peekPending ? secondCard(model) : { natural: 0, missing: 0 }
    const declined: OddsInput = { ...input, peekCleared: model.american, surrenderWindow: 'closed' }
    const continuation = (1 - check.natural - check.missing) > EPSILON
      ? evaluateInput(declined, options).reduce<ActionEvaluation | undefined>((best, next) => !best || next.ev > best.ev ? next : best, undefined)
      : undefined
    const result = empty()
    add(result, check.natural, -1)
    add(result, check.missing, 0)
    if (continuation) mix(result, [continuation.ev, continuation.winProb, continuation.pushProb, continuation.loseProb,
      continuation.bustProb], 1 - check.natural - check.missing)
    results.push({ action: 'decline', ...report(result, continuation?.method ?? 'exact') })
  }
  return results
}

/** Evaluate only the options actually available to the current seat, or supply a standalone public input. */
export function evaluateActions(source: GameState | OddsInput, options: OddsOptions = {}): ActionEvaluation[] {
  if (!('phase' in source)) return evaluateInput(source, options)
  const actions = currentLegalActions(source)
  if (!source.turn || !source.dealer[0] || !actions.length) return []
  const { seat, hand } = source.turn
  const player = source.seats[seat]!
  const focal = player.hands[hand]!
  return evaluateInput({ hand: focal, dealerUpcard: source.dealer[0], rules: source.rules,
    remaining: getVisibleRemainingCounts(source.shoe, source.rules), peekCleared: source.peek === 'clear',
    splitsUsed: player.splitsUsed, extraWagers: Math.floor(player.balanceTicks / focal.wagerTicks),
    surrenderWindow: source.phase === 'early_surrender' ? 'early' : 'late',
  }, options, actions)
}

/** Finite recursion conditioned only on the simulated public draws, never the realized hole. */
function exactFinite(input: OddsInput, start: Model, action: 'hit' | 'split', maxStates: number): ActionOdds {
  type Completed = readonly [score: number, stake: number]
  const pair = value(input.hand.cards[0]!)
  const restricted = action === 'split' && pair === 1 && !input.rules.hitSplitAces
  const memo = new Map<string, Totals>()
  const voided = (): Totals => [0, 0, 1, 0, 0]
  function cached(key: string, work: () => Totals): Totals {
    const existing = memo.get(key)
    if (existing) return existing
    if (memo.size >= maxStates) throw new RangeError('Exact odds exceeded the state budget; use fast mode or raise maxExactStates')
    // Count in-flight nodes too. Every recursive transition consumes a card or completes a hand, so cycles are impossible.
    memo.set(key, voided())
    const answer = work()
    memo.set(key, answer)
    return answer
  }
  function draw(model: Model, next: (after: Model, rank: number) => Totals): Totals {
    const weights = drawWeights(model)
    const answer = empty()
    let drew = false
    weights.forEach((p, i) => {
      if (!p) return
      drew = true
      mix(answer, next(remove(model, i), i + 1), p)
    })
    return drew ? answer : voided()
  }
  function settle(model: Model, completed: readonly Completed[]): Totals {
    const answer = empty()
    const allBust = completed.every(([score]) => score > 21)
    if (allBust) {
      add(answer, 1, -completed.reduce((net, [, stake]) => net + stake, 0), action === 'hit')
      return answer
    }
    dealerDistribution(model).forEach((p, dealer) => {
      if (!p) return
      const net = completed.reduce((net, [score, stake]) => net + stake * standingNet(score, dealer), 0)
      add(answer, p, net)
    })
    return answer
  }
  function pending(model: Model, hands: number, resplits: number, budget: number, completed: readonly Completed[]): Totals {
    if (!hands) return settle(model, completed)
    return draw(model, (after, card) => play(after, pair + card, pair === 1 || card === 1,
      hands - 1, resplits, budget, completed, card))
  }
  function play(model: Model, hard: number, ace: boolean, hands: number, resplits: number, budget: number,
    completed: readonly Completed[], firstDraw?: number): Totals {
    const score = Math.min(22, total(hard, ace))
    const key = `${model.counts!.join(',')}/${hard}/${+ace}/${hands}/${resplits}/${budget}/${firstDraw ?? 0}/${completed.map(h => h.join(':')).join(';')}`
    return cached(key, () => {
      const finish = (after: Model, end: number, stake: number, funds: number) =>
        pending(after, hands, resplits, funds, [...completed, [end, stake]])
      let best = finish(model, score, 1, budget)
      if (score >= 21) return best
      if (!restricted) {
        const hit = draw(model, (after, card) => play(after, hard + card, ace || card === 1, hands, resplits, budget, completed))
        if (hit[0] > best[0] + EPSILON) best = hit
        const rule = input.rules.doubleRule
        if (firstDraw !== undefined && budget > 0 && input.rules.doubleAfterSplit
          && (rule === 'any' || (score <= 11 && score >= (rule === '9-11' ? 9 : 10)))) {
          const doubled = draw(model, (after, card) => finish(after, Math.min(22, total(hard + card, ace || card === 1)), 2, budget - 1))
          if (doubled[0] > best[0] + EPSILON) best = doubled
        }
      }
      if (firstDraw === pair && resplits > 0 && budget > 0 && (pair !== 1 || input.rules.resplitAces)) {
        const split = pending(model, hands + 2, resplits - 1, budget - 1, completed)
        if (split[0] > best[0] + EPSILON) best = split
      }
      return best
    })
  }
  if (action === 'hit') {
    const { hardTotal } = evaluateHand(input.hand.cards, input.hand.fromSplit)
    const ace = input.hand.cards.some(card => card.rank === 'A')
    return report(draw(start, (after, card) => play(after, hardTotal + card, ace || card === 1, 0, 0, 0, [])), 'exact')
  }
  return report(pending(start, 2, input.rules.maxSplits - (input.splitsUsed ?? 0) - 1,
    Math.min(input.extraWagers ?? 20, 2 * input.rules.maxSplits + 1) - 1, []), 'exact')
}
