import { useEffect, useMemo, useRef, useState } from 'react'
import { ActionBar } from './components/ActionBar'
import { FeedbackPill, HintButton, HintCard, WhyCard } from './components/CoachPanel'
import { HudBody, HudPanel, HudSummary } from './components/OddsHud'
import { Table } from './components/Table'
import { TopBar } from './components/TopBar'
import type { Mode } from './components/TopBar'
import { evaluateDecision } from './engine'
import type { Action, DecisionAction } from './engine'
import { buildFeedback, hintSections, nextTier, turnKey } from './ui/coach'
import type { Feedback } from './ui/coach'
import { hudData, liveHandOdds } from './ui/hud'
import { useGame } from './ui/useGame'
import type { FeltTheme } from './ui/useGame'

function useMedia(query: string) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const list = window.matchMedia(query)
    const onChange = () => setMatch(list.matches)
    list.addEventListener('change', onChange)
    return () => list.removeEventListener('change', onChange)
  }, [query])
  return match
}

const OPTIMAL_TOAST_MS = 3500

export default function App() {
  const game = useGame()
  const portrait = useMedia('(orientation: portrait) and (max-width: 700px)')
  const compact = useMedia('(max-width: 1023px)')
  const [theme, setTheme] = useState<FeltTheme>('emerald')
  const [mode, setMode] = useState<Mode>('training')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [hudOpen, setHudOpen] = useState(true)
  const [hudExpanded, setHudExpanded] = useState(false)
  const [showCount, setShowCount] = useState(false)
  const [coachOpen, setCoachOpen] = useState(true)
  const training = mode === 'training'

  // Public-information projections. Live odds wait until every dealt card is on the table.
  const live = useMemo(() => (game.canAct ? liveHandOdds(game.state) : null), [game.canAct, game.state])
  const hud = useMemo(() => hudData(game.display, live), [game.display, live])

  // The decision is evaluated once per human turn and reused for hints and post-move feedback.
  const evaluation = useMemo(
    () => (training && game.canAct ? evaluateDecision(game.state) : null), [training, game.canAct, game.state])
  const key = game.canAct ? turnKey(game.state, game.round) : null
  const [hint, setHint] = useState<{ key: string | null; tier: 0 | 1 | 2 | 3; hidden: boolean }>({ key: null, tier: 0, hidden: false })
  const tier = hint.key === key ? hint.tier : 0
  const hintHidden = hint.key === key && hint.hidden
  const sections = hintSections(evaluation, tier)

  const [feedback, setFeedback] = useState<(Feedback & { id: number }) | null>(null)
  const [whyOpen, setWhyOpen] = useState(false)
  const feedbackIds = useRef(0)
  useEffect(() => {
    if (!feedback?.optimal) return
    const t = setTimeout(() => setFeedback(current => (current?.id === feedback.id ? null : current)), OPTIMAL_TOAST_MS)
    return () => clearTimeout(t)
  }, [feedback])

  const record = (action: DecisionAction) => {
    const built = training ? buildFeedback(evaluation, action) : null
    setWhyOpen(false)
    if (built) setFeedback({ ...built, id: ++feedbackIds.current })
  }
  const actions = {
    ...game.actions,
    act(action: Action) { record(action); game.actions.act(action) },
    decline() { record('decline'); game.actions.decline() },
    next() { setFeedback(null); setWhyOpen(false); game.actions.next() },
    newTable(setup: Parameters<typeof game.actions.newTable>[0]) { setFeedback(null); game.actions.newTable(setup) },
  }

  const showHint = training && coachOpen && game.canAct && evaluation !== null
  const shownFeedback = training ? feedback : null
  const hintButton = showHint ? (
    <HintButton tier={tier} onClick={() => setHint({ key, tier: nextTier(tier), hidden: false })} />
  ) : null

  return (
    <div className="flex h-dvh flex-col bg-[radial-gradient(ellipse_at_top,#17201c,#070a09_70%)]">
      <TopBar theme={theme} setTheme={setTheme} mode={mode} setMode={setMode}
        settingsOpen={settingsOpen} toggleSettings={() => setSettingsOpen(o => !o)}
        hudOpen={hudOpen} toggleHud={() => setHudOpen(o => !o)}
        coachOpen={coachOpen} toggleCoach={() => setCoachOpen(o => !o)}
        hudSummary={compact ? <HudSummary data={hud} expanded={hudExpanded} onToggle={() => setHudExpanded(e => !e)} /> : null}
        hudOverlay={compact && hudOpen && hudExpanded ? (
          <div className="absolute inset-x-2 top-full z-30 mt-1 rounded-2xl border border-white/15 bg-stone-950/95 p-3 shadow-2xl sm:left-auto sm:w-80">
            <HudBody data={hud} showCount={showCount} onToggleCount={() => setShowCount(c => !c)} />
          </div>
        ) : null}
        setup={game.setup} onNewTable={actions.newTable} />
      <div className="flex min-h-0 flex-1">
        <main className="table-wrap relative min-h-0 min-w-0 flex-1">
          <Table state={game.state} display={game.display} configs={game.configs} revealed={game.revealed}
            busy={game.busy} theme={theme} portrait={portrait} />
        </main>
        {hudOpen ? <HudPanel data={hud} showCount={showCount} onToggleCount={() => setShowCount(c => !c)} /> : null}
      </div>
      <div className="relative shrink-0">
        {(shownFeedback || (sections.length > 0 && !hintHidden)) ? (
          <div className="pointer-events-none flex flex-col items-start gap-1.5 px-2 pb-1.5 pt-1 short:absolute short:inset-x-2 short:bottom-1 short:p-0">
            {shownFeedback ? (
              <div className="pointer-events-auto">
                <FeedbackPill feedback={shownFeedback} whyOpen={whyOpen} onWhy={() => setWhyOpen(o => !o)}
                  onDismiss={() => { setFeedback(null); setWhyOpen(false) }} />
              </div>
            ) : null}
            {shownFeedback && whyOpen && !shownFeedback.optimal ? (
              <div className="pointer-events-auto w-full"><WhyCard feedback={shownFeedback} onClose={() => setWhyOpen(false)} /></div>
            ) : sections.length > 0 && !hintHidden && showHint ? (
              <div className="pointer-events-auto w-full"><HintCard sections={sections} onClose={() => setHint({ key, tier, hidden: true })} /></div>
            ) : null}
          </div>
        ) : null}
      </div>
      <ActionBar state={game.state} configs={game.configs} busy={game.busy} legal={game.legal}
        humanBet={game.humanBet} humanBalance={game.humanBalance} lastBet={game.lastBet} actions={actions}
        extra={hintButton} />
    </div>
  )
}
