import { hintButtonLabel } from '../ui/coach'
import type { CoachTier, Feedback, HintSection } from '../ui/coach'

/** Neutral styling on purpose: nothing about this control points at an action button. */
export function HintButton({ tier, onClick }: { tier: CoachTier; onClick(): void }) {
  const done = tier >= 3
  return (
    <button type="button" onClick={onClick} disabled={done} aria-label={`Coach: ${hintButtonLabel(tier)}`}
      className="min-h-14 shrink-0 rounded-2xl border-2 border-dashed border-amber-200/60 px-3 text-sm font-bold text-amber-100 transition active:scale-95 disabled:opacity-50">
      <span aria-hidden="true">💡</span> {hintButtonLabel(tier)}
      <span className="block text-[10px] font-medium text-amber-200/60">{Math.min(tier, 3)}/3</span>
    </button>
  )
}

export function HintCard({ sections, onClose }: { sections: readonly HintSection[]; onClose(): void }) {
  if (!sections.length) return null
  return (
    <section aria-label="Coach hint" aria-live="polite"
      className="relative grid max-h-[34svh] gap-x-4 gap-y-1.5 overflow-y-auto rounded-xl border border-amber-200/30 bg-stone-950/95 p-2.5 pr-8 text-xs leading-snug short:max-h-[130px] short:auto-cols-fr short:grid-flow-col">
      <button type="button" onClick={onClose} aria-label="Hide hint"
        className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full text-stone-400 hover:text-white">×</button>
      {sections.map(section => (
        <div key={section.tier}>
          <h3 className={`text-[10px] font-bold uppercase tracking-widest ${section.tier === 3 ? 'text-emerald-300' : 'text-amber-200'}`}>{section.title}</h3>
          <p className={`text-stone-200 ${section.moves ? 'short:hidden narrow:hidden' : ''}`}>{section.text}</p>
          {section.moves ? (
            <div className="mt-1 grid grid-cols-2 gap-1.5">
              {section.moves.map(move => (
                <div key={move.action} className="rounded-lg bg-white/5 px-2 py-1">
                  <div className="font-semibold text-amber-100">{move.name}</div>
                  <div className="tabular-nums text-stone-300">{move.ev}</div>
                  <div className="tabular-nums text-stone-400">Win {move.win} · Bust {move.bust}</div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ))}
    </section>
  )
}

interface FeedbackProps { feedback: Feedback; whyOpen: boolean; onWhy(): void; onDismiss(): void }

/** Non-blocking: sits in the layout strip above the action bar; the game keeps running. */
export function FeedbackPill({ feedback, whyOpen, onWhy, onDismiss }: FeedbackProps) {
  return (
    <div role="status" aria-live="polite"
      className={`badge-pop flex items-center gap-1.5 rounded-full py-1 pl-3 pr-1 text-xs font-bold ${feedback.optimal
        ? 'bg-emerald-400 text-emerald-950' : 'bg-amber-300 text-amber-950'}`}>
      <span aria-hidden="true">{feedback.optimal ? '✓' : '!'}</span>
      <span>{feedback.label}</span>
      {!feedback.optimal ? (
        <button type="button" onClick={onWhy} aria-expanded={whyOpen}
          className="min-h-7 rounded-full bg-amber-950/15 px-2.5 font-bold active:scale-95">Why?</button>
      ) : null}
      <button type="button" onClick={onDismiss} aria-label="Dismiss feedback"
        className="grid h-7 w-7 place-items-center rounded-full text-sm opacity-70">×</button>
    </div>
  )
}

export function WhyCard({ feedback, onClose }: { feedback: Feedback; onClose(): void }) {
  return (
    <section aria-label="Why this was suboptimal" className="relative max-h-[34svh] overflow-y-auto rounded-xl border border-amber-300/40 bg-stone-950/95 p-2.5 pr-8 text-xs leading-snug short:max-h-[130px]">
      <button type="button" onClick={onClose} aria-label="Close explanation"
        className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full text-stone-400 hover:text-white">×</button>
      <p className="text-stone-200">{feedback.explanation}</p>
      <div className="mt-1 grid grid-cols-2 gap-1.5">
        {feedback.moves.map(move => (
          <div key={move.action} className="rounded-lg bg-white/5 px-2 py-1">
            <div className="font-semibold text-amber-100">{move.name}</div>
            <div className="tabular-nums text-stone-300">{move.ev}</div>
          </div>
        ))}
      </div>
    </section>
  )
}
