import type { Card as CardModel, Suit } from '../engine'

const SUIT_PATHS: Record<Suit, string> = {
  hearts: 'M12 21C12 21 3 14.5 3 8.5A4.5 4.5 0 0 1 12 6.5A4.5 4.5 0 0 1 21 8.5C21 14.5 12 21 12 21Z',
  diamonds: 'M12 2L21 12L12 22L3 12Z',
  spades: 'M12 2C12 2 3 9 3 14A4.5 4.5 0 0 0 11 16.5C11 19 10 20.5 8 22L16 22C14 20.5 13 19 13 16.5A4.5 4.5 0 0 0 21 14C21 9 12 2 12 2Z',
  clubs: 'M12 2.5A4.5 4.5 0 0 0 10.2 11A4.6 4.6 0 1 0 11 16.6C11 19 10 20.5 8 22L16 22C14 20.5 13 19 13 16.6A4.6 4.6 0 1 0 13.8 11A4.5 4.5 0 0 0 12 2.5Z',
}
const isRed = (suit: Suit) => suit === 'hearts' || suit === 'diamonds'

function Suit({ suit, x, y, size, flip = false }: { suit: Suit; x: number; y: number; size: number; flip?: boolean }) {
  const s = size / 24
  return <path d={SUIT_PATHS[suit]}
    transform={`translate(${x} ${y}) scale(${s}) ${flip ? 'rotate(180 12 12)' : ''}`} />
}

export function CardFace({ card }: { card: CardModel }) {
  const color = isRed(card.suit) ? '#c1272d' : '#14181c'
  const face = ['J', 'Q', 'K'].includes(card.rank)
  const rankSize = card.rank === '10' ? 22 : 26
  return (
    <svg viewBox="0 0 100 140" className="h-full w-full" role="img" aria-label={`${card.rank} of ${card.suit}`}>
      <rect x="1" y="1" width="98" height="138" rx="9" fill="#fbf8f0" stroke="#cfc7b4" strokeWidth="1.5" />
      <g fill={color}>
        <text x="9" y="26" fontSize={rankSize} fontWeight="700" fontFamily="Georgia, serif">{card.rank}</text>
        <Suit suit={card.suit} x={9} y={31} size={16} />
        <g transform="rotate(180 50 70)">
          <text x="9" y="26" fontSize={rankSize} fontWeight="700" fontFamily="Georgia, serif">{card.rank}</text>
          <Suit suit={card.suit} x={9} y={31} size={16} />
        </g>
        {face ? (
          <>
            <rect x="27" y="36" width="46" height="68" rx="5" fill="none" stroke={color} strokeWidth="1.6" opacity="0.7" />
            <text x="50" y="82" textAnchor="middle" fontSize="38" fontWeight="700" fontFamily="Georgia, serif">{card.rank}</text>
            <Suit suit={card.suit} x={38} y={40} size={10} />
            <Suit suit={card.suit} x={52} y={90} size={10} flip />
          </>
        ) : (
          <Suit suit={card.suit} x={28} y={46} size={44} />
        )}
      </g>
    </svg>
  )
}

export function CardBack() {
  return (
    <svg viewBox="0 0 100 140" className="h-full w-full" aria-label="Face-down card">
      <defs>
        <pattern id="back-diamonds" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="10" height="10" fill="#7a1426" />
          <path d="M0 5H10M5 0V10" stroke="#c9a24b" strokeWidth="0.7" opacity="0.8" />
        </pattern>
      </defs>
      <rect x="1" y="1" width="98" height="138" rx="9" fill="#fbf8f0" stroke="#cfc7b4" strokeWidth="1.5" />
      <rect x="7" y="7" width="86" height="126" rx="5" fill="url(#back-diamonds)" stroke="#c9a24b" strokeWidth="1.5" />
      <rect x="13" y="13" width="74" height="114" rx="3" fill="none" stroke="#e7cf8e" strokeWidth="0.8" />
      <circle cx="50" cy="70" r="16" fill="#5a0d1c" stroke="#e7cf8e" strokeWidth="1.2" />
      <path d="M50 58L58 70L50 82L42 70Z" fill="#e7cf8e" />
    </svg>
  )
}

interface Props {
  /** Undefined for the hidden hole card: its face is never passed to the UI. */
  card?: CardModel
  faceDown?: boolean
  className?: string
}

/** Keep the React key stable per table slot so a hole card flips instead of remounting. */
export function PlayingCard({ card, faceDown = false, className = '' }: Props) {
  const down = faceDown || !card
  return (
    <div className={`card-deal relative shrink-0 drop-shadow-[0_2px_3px_rgba(0,0,0,0.55)] ${className}`}
      style={{ width: 'var(--cw)', aspectRatio: '5 / 7', perspective: 700 }}>
      <div className="card-flip relative h-full w-full" style={{ transform: down ? 'rotateY(180deg)' : 'none' }}>
        <div className="card-face absolute inset-0">{card ? <CardFace card={card} /> : null}</div>
        <div className="card-face absolute inset-0" style={{ transform: 'rotateY(180deg)' }}><CardBack /></div>
      </div>
    </div>
  )
}
