export const CHIP_VALUES = [5, 25, 100, 500] as const
const DENOMS = [500, 100, 25, 5, 1] as const
type Denom = typeof DENOMS[number]

const CHIP_STYLE: Record<Denom, { fill: string; edge: string; text: string }> = {
  1: { fill: '#e9e6dc', edge: '#8b8778', text: '#2b2a25' },
  5: { fill: '#b3202a', edge: '#f3d9dc', text: '#ffffff' },
  25: { fill: '#1f7a46', edge: '#d8f0e0', text: '#ffffff' },
  100: { fill: '#1d1d22', edge: '#d9c27a', text: '#f4e3a5' },
  500: { fill: '#5b2a86', edge: '#e5d4f5', text: '#ffffff' },
}

export function Chip({ value, size = 44 }: { value: Denom; size?: number }) {
  const c = CHIP_STYLE[value]
  const edges = Array.from({ length: 8 }, (_, i) => i * 45)
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
      <circle cx="50" cy="50" r="48" fill={c.fill} stroke="rgba(0,0,0,0.5)" strokeWidth="1.5" />
      {edges.map(a => <rect key={a} x="44" y="2" width="12" height="14" rx="2" fill={c.edge} transform={`rotate(${a} 50 50)`} />)}
      <circle cx="50" cy="50" r="32" fill="none" stroke={c.edge} strokeWidth="2" strokeDasharray="3 3" />
      <circle cx="50" cy="50" r="27" fill={c.fill} stroke="rgba(0,0,0,0.25)" />
      <text x="50" y="58" textAnchor="middle" fontSize={value >= 100 ? 22 : 26} fontWeight="700" fill={c.text}
        fontFamily="Georgia, serif">{value}</text>
    </svg>
  )
}

/** Greedy chip breakdown, largest first. */
export function breakdown(amount: number): Array<{ value: Denom; count: number }> {
  let left = Math.max(0, Math.floor(amount))
  const out: Array<{ value: Denom; count: number }> = []
  for (const value of DENOMS) {
    const count = Math.floor(left / value)
    if (count) { out.push({ value, count }); left -= count * value }
  }
  return out
}

/** Stacked chips for a wager. Each denomination is its own column, capped visually at 6 chips. */
export function ChipStack({ amount, size = 28 }: { amount: number; size?: number }) {
  if (amount <= 0) return null
  const columns = breakdown(amount).slice(0, 4)
  const step = Math.max(3, Math.round(size / 7))
  return (
    <div className="flex items-end gap-0.5" aria-label={`Wager $${amount}`}>
      {columns.map(({ value, count }) => {
        const shown = Math.min(count, 6)
        return (
          <div key={value} className="relative" style={{ width: size, height: size + (shown - 1) * step }}>
            {Array.from({ length: shown }, (_, i) => (
              <div key={i} className="chip-drop absolute left-0" style={{ bottom: i * step }}>
                <Chip value={value} size={size} />
              </div>
            ))}
          </div>
        )
      })}
    </div>
  )
}

interface TrayProps {
  balance: number
  disabled?: boolean
  onChip: (value: number) => void
}

export function ChipTray({ balance, disabled, onChip }: TrayProps) {
  return (
    <div className="flex items-center gap-1.5 sm:gap-2">
      {CHIP_VALUES.map(value => {
        const blocked = disabled || balance < value
        return (
          <button key={value} type="button" disabled={blocked} onClick={() => onChip(value)}
            aria-label={`Add $${value} chip`}
            className="grid min-h-12 min-w-12 place-items-center rounded-full transition active:scale-90 enabled:hover:-translate-y-0.5 disabled:opacity-35">
            <Chip value={value} size={46} />
          </button>
        )
      })}
    </div>
  )
}
