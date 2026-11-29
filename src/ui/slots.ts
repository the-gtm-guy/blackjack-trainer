import { evaluateHand } from '../engine'
import type { Card, GameState } from '../engine'

/**
 * A "slot" is one card position on the table. The engine can add several cards in a
 * single step (initial deal, split, dealer drawing), so the UI reveals slots one at a
 * time in `order` without touching engine state. Dealer slot `d{n}` includes the hidden
 * hole card as a face-down placeholder; its face is never read here.
 */
export interface Slot { readonly key: string; readonly order: number }

export const playerKey = (seat: number, hand: number, index: number) => `p${seat}.${hand}.${index}`
export const dealerKey = (index: number) => `d${index}`

export function cardSlots(state: GameState): Slot[] {
  const slots: Slot[] = []
  state.seats.forEach((seat, s) => seat.hands.forEach((hand, h) => hand.cards.forEach((_, i) =>
    slots.push({ key: playerKey(s, h, i), order: i * 1000 + s * 10 + h }))))
  const dealerCount = state.dealer.length + (state.shoe.holeCard ? 1 : 0)
  for (let i = 0; i < dealerCount; i++) slots.push({ key: dealerKey(i), order: i * 1000 + 500 })
  return slots.sort((a, b) => a.order - b.order)
}

/** First slot not yet revealed, in deal order. */
export function nextHiddenSlot(state: GameState, revealed: ReadonlySet<string>): string | null {
  return cardSlots(state).find(slot => !revealed.has(slot.key))?.key ?? null
}

/** Leading cards of a hand whose slots are already revealed. */
export function visiblePrefix(cards: readonly Card[], keyOf: (index: number) => string,
  revealed: ReadonlySet<string>): Card[] {
  const out: Card[] = []
  for (let i = 0; i < cards.length && revealed.has(keyOf(i)); i++) out.push(cards[i]!)
  return out
}

export function handLabel(cards: readonly Card[], fromSplit = false): string | null {
  if (!cards.length) return null
  const score = evaluateHand(cards, fromSplit)
  if (cards.length === 1) return String(score.total)
  if (score.natural) return 'Blackjack'
  if (score.bust) return `Bust ${score.total}`
  return score.soft && score.total < 21 ? `Soft ${score.total}` : String(score.total)
}

export function outcomeLabel(outcome: string, status: string): { text: string; tone: 'good' | 'bad' | 'neutral' } {
  switch (outcome) {
    case 'win': return { text: 'Win', tone: 'good' }
    case 'blackjack': return { text: 'Blackjack', tone: 'good' }
    case 'push': return { text: 'Push', tone: 'neutral' }
    case 'surrender': return { text: 'Surrender', tone: 'neutral' }
    case 'void': return { text: 'Void', tone: 'neutral' }
    default: return { text: status === 'bust' ? 'Bust' : 'Lose', tone: 'bad' }
  }
}

export function feltArcText(rules: GameState['rules']) {
  const pays = rules.blackjackPayout === 1.5 ? '3 TO 2' : rules.blackjackPayout === 1.2 ? '6 TO 5' : 'EVEN MONEY'
  const dealer = rules.dealerSoft17 === 'S17' ? 'DEALER STANDS ON ALL 17s' : 'DEALER HITS SOFT 17'
  const dbl = rules.doubleRule === 'any' ? 'DOUBLE ANY TWO CARDS' : `DOUBLE ON ${rules.doubleRule.replace('-', '–')}`
  const peek = rules.holeCardRule === 'american_peek' ? 'DEALER PEEKS' : 'NO HOLE CARD'
  const surrender = rules.surrender === 'none' ? 'NO SURRENDER' : `${rules.surrender.toUpperCase()} SURRENDER`
  return {
    line1: `BLACKJACK PAYS ${pays} — ${dealer}`,
    line2: `${dbl}${rules.doubleAfterSplit ? ' · DAS' : ''} · ${surrender} · ${peek}`,
  }
}
