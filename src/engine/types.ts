export type DeckCount = 1 | 2 | 3 | 4 | 6 | 8 | 'unlimited'
export type BlackjackPayout = 1.5 | 1.2 | 1.0
export type DealerSoft17 = 'S17' | 'H17'
export type DoubleRule = 'any' | '9-11' | '10-11'
export type SurrenderRule = 'none' | 'late' | 'early'
export type HoleCardRule = 'american_peek' | 'european_no_hole_card'

export interface Rules {
  readonly deckCount: DeckCount
  readonly blackjackPayout: BlackjackPayout
  readonly dealerSoft17: DealerSoft17
  readonly doubleRule: DoubleRule
  readonly doubleAfterSplit: boolean
  /** Number of split operations allowed per seat per round, not the number of resulting hands. */
  readonly maxSplits: 1 | 2 | 3 | 4
  readonly resplitAces: boolean
  readonly hitSplitAces: boolean
  readonly surrender: SurrenderRule
  readonly holeCardRule: HoleCardRule
  readonly penetration: number
}

export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'] as const
export const SUITS = ['clubs', 'diamonds', 'hearts', 'spades'] as const
export type Rank = typeof RANKS[number]
export type Suit = typeof SUITS[number]
export interface Card { readonly rank: Rank; readonly suit: Suit }
export type RankCounts = Readonly<Record<Rank, number>>
export type RandomSource = () => number
export type Action = 'hit' | 'stand' | 'double' | 'split' | 'surrender'
export type HandStatus = 'playing' | 'stood' | 'bust' | 'surrendered'
export interface Hand {
  readonly cards: readonly Card[]
  readonly fromSplit: boolean
  readonly splitAces: boolean
  readonly decisions: number
  readonly status: HandStatus
}
