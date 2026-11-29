import { RANKS, SUITS } from './types'
import type { Card, RandomSource, RankCounts, Rules } from './types'

interface ShoeBase {
  readonly visible: readonly Card[]
  readonly holeCard: Card | null
  readonly discard: readonly Card[]
}
export interface FiniteShoe extends ShoeBase {
  readonly kind: 'finite'
  readonly remaining: readonly Card[]
  readonly counts: RankCounts
  readonly startingSize: number
  readonly cutAt: number
  readonly reshufflePending: boolean
}
export interface UnlimitedShoe extends ShoeBase {
  readonly kind: 'unlimited'
  readonly remaining: null
  readonly counts: null
  readonly reshufflePending: false
}
export type Shoe = FiniteShoe | UnlimitedShoe
export class ShoeExhaustedError extends Error {
  constructor() { super('No cards remain in the finite shoe'); this.name = 'ShoeExhaustedError' }
}

const DECK: readonly Card[] = SUITS.flatMap(suit => RANKS.map(rank => Object.freeze({ rank, suit })))
function randomIndex(size: number, random: RandomSource): number {
  const value = random()
  if (!(value >= 0 && value < 1)) throw new RangeError('Random source must return a value in [0, 1)')
  return Math.floor(value * size)
}

export function createShoe(rules: Rules, random: RandomSource = Math.random): Shoe {
  const zones = { visible: [], holeCard: null, discard: [] } as const
  if (rules.deckCount === 'unlimited') {
    return { ...zones, kind: 'unlimited', remaining: null, counts: null, reshufflePending: false }
  }
  const deckCount = rules.deckCount
  const remaining = Array.from({ length: deckCount }, () => DECK).flat()
  for (let i = remaining.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1, random)
    ;[remaining[i], remaining[j]] = [remaining[j]!, remaining[i]!]
  }
  const counts = Object.fromEntries(RANKS.map(rank => [rank, 4 * deckCount])) as RankCounts
  const startingSize = remaining.length
  return { ...zones, kind: 'finite', remaining, counts, startingSize,
    cutAt: Math.ceil(startingSize * rules.penetration), reshufflePending: false }
}

/** Remaining arrays are stored bottom-to-top; the last card is drawn first. */
export function drawCard(shoe: Shoe, visibility: 'visible' | 'hole' = 'visible',
  random: RandomSource = Math.random): { readonly card: Card; readonly shoe: Shoe } {
  if (visibility === 'hole' && shoe.holeCard) throw new Error('Dealer already has a hole card')
  const card = shoe.kind === 'finite' ? shoe.remaining.at(-1) : DECK[randomIndex(DECK.length, random)]
  if (!card) throw new ShoeExhaustedError()
  const zones = visibility === 'visible' ? { visible: [...shoe.visible, card] } : { holeCard: card }
  if (shoe.kind === 'unlimited') return { card, shoe: { ...shoe, ...zones } }
  const remaining = shoe.remaining.slice(0, -1)
  return { card, shoe: { ...shoe, ...zones, remaining,
    counts: { ...shoe.counts, [card.rank]: shoe.counts[card.rank] - 1 },
    reshufflePending: shoe.reshufflePending || shoe.startingSize - remaining.length >= shoe.cutAt } }
}

export function revealHoleCard(shoe: Shoe): Shoe {
  return shoe.holeCard ? { ...shoe, holeCard: null, visible: [...shoe.visible, shoe.holeCard] } : shoe
}

export function discardTable(shoe: Shoe): Shoe {
  return { ...shoe, visible: [], holeCard: null,
    discard: [...shoe.discard, ...shoe.visible, ...(shoe.holeCard ? [shoe.holeCard] : [])] }
}

export function prepareNextShoe(shoe: Shoe, rules: Rules, random: RandomSource = Math.random): Shoe {
  if (shoe.reshufflePending) return createShoe(rules, random)
  // Replacement draws have no persistent physical tray; clear the logical tray between rounds.
  return shoe.kind === 'unlimited' ? { ...discardTable(shoe), discard: [] } : discardTable(shoe)
}
