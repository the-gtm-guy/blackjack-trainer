import { useEffect, useMemo, useRef, useState } from 'react'
import { ActionBar } from './components/ActionBar'
import { FeedbackPill, HintButton, HintCard, WhyCard } from './components/CoachPanel'
import { HudBody, HudPanel, HudSummary } from './components/OddsHud'
import { SettingsDrawer } from './components/SettingsDrawer'
import { StatsModal } from './components/StatsModal'
import { Table } from './components/Table'
import { TopBar } from './components/TopBar'
import { evaluateDecision, TICKS_PER_MINOR_UNIT } from './engine'
import type { Action, DecisionAction } from './engine'
import { buildFeedback, hintSections, nextTier, turnKey } from './ui/coach'
import type { Feedback } from './ui/coach'
import { hudData, liveHandOdds } from './ui/hud'
import { loadPrefs, savePrefs } from './ui/persistence'
import type { Mode } from './ui/persistence'
import { sound } from './ui/sound'
import { EMPTY_STATS, gradeDecision, recordDecision, recordRound } from './ui/stats'
import type { SessionStats } from './ui/stats'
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
  const [prefs] = useState(() => loadPrefs())
  const game = useGame(prefs.setup)
  const portrait = useMedia('(orientation: portrait) and (max-width: 700px)')
  const compact = useMedia('(max-width: 1023px)')
  const [theme, setTheme] = useState<FeltTheme>(prefs.theme)
  const [mode, setMode] = useState<Mode>(prefs.mode)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [statsOpen, setStatsOpen] = useState(false)
  const [stats, setStats] = useState<SessionStats>(EMPTY_STATS)
  const [hudOpen, setHudOpen] = useState(true)
  const [hudExpanded, setHudExpanded] = useState(false)
  const [showCount, setShowCount] = useState(false)
  const [coachOpen, setCoachOpen] = useState(true)
  const [muted, setMuted] = useState(() => sound.muted)
  const training = mode === 'training'

  // Browsers only start audio inside a user gesture, so the first tap or key unlocks the engine.
  useEffect(() => {
    const unlock = () => sound.unlock()
    const once = { once: true, capture: true } as const
    window.addEventListener('pointerdown', unlock, once)
    window.addEventListener('keydown', unlock, once)
    return () => {
      window.removeEventListener('pointerdown', unlock, once)
      window.removeEventListener('keydown', unlock, once)
    }
  }, [])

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

  // Preferences survive reloads; only the table setup, felt and mode are saved, never cards or balances.
  useEffect(() => { savePrefs({ theme, mode, setup: game.setup }) }, [theme, mode, game.setup])

  // Cards hitting the felt. One cue per reveal tick, never a burst, so a fast deal stays crisp.
  const dealt = useRef(0)
  useEffect(() => {
    if (game.revealed.size > dealt.current) sound.play('deal')
    dealt.current = game.revealed.size
  }, [game.revealed])

  // Session stats. Each settled round is counted once, after its cards are all on show.
  const countedRound = useRef(-1)
  useEffect(() => {
    if (game.busy || game.state.phase !== 'settled' || countedRound.current === game.round) return
    countedRound.current = game.round
    const settled = game.state.seats[game.humanSeat]!.hands.flatMap(h => (h.settlement ? [h.settlement] : []))
    setStats(s => recordRound(s, settled))
    // One cue per round, read from the human's own hands; a push or a void stays silent.
    const net = settled.reduce((sum, s) => sum + s.netTicks, 0)
    if (settled.some(s => s.outcome === 'blackjack')) sound.play('blackjack')
    else if (net > 0) sound.play('win')
    else if (net < 0) sound.play('lose')
  }, [game.busy, game.state, game.round, game.humanSeat])

  // Decisions are graded in both modes. Game Mode computes the evaluation only at the moment of the move.
  const lastGraded = useRef<string | null>(null)
  const gradeMove = (action: DecisionAction) => {
    if (!game.canAct || !game.state.turn || key === null || lastGraded.current === key) return
    lastGraded.current = key
    const result = gradeDecision(evaluation ?? evaluateDecision(game.state), action)
    const hand = game.state.seats[game.humanSeat]!.hands[game.state.turn.hand]
    setStats(s => recordDecision(s, result, hand ? hand.wagerTicks / TICKS_PER_MINOR_UNIT : 0))
  }

  const record = (action: DecisionAction) => {
    gradeMove(action)
    const built = training ? buildFeedback(evaluation, action) : null
    setWhyOpen(false)
    if (built) setFeedback({ ...built, id: ++feedbackIds.current })
  }
  // Chips only clink when they actually land, so the guards mirror the engine's own.
  const actions = {
    ...game.actions,
    addChip(value: number) {
      if (game.state.phase === 'betting' && value <= game.humanBalance) sound.play('chip')
      game.actions.addChip(value)
    },
    rebet() {
      if (game.state.phase === 'betting' && game.lastBet > 0) sound.play('chip')
      game.actions.rebet()
    },
    deal() {
      if (game.state.phase === 'betting' && game.humanBet >= 1) sound.play('chip')
      game.actions.deal()
    },
    act(action: Action) {
      record(action)
      if (game.canAct && (action === 'double' || action === 'split')) sound.play('chip')
      game.actions.act(action)
    },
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
      <TopBar mode={mode} setMode={setMode}
        settingsOpen={settingsOpen} openSettings={() => setSettingsOpen(true)} openStats={() => setStatsOpen(true)}
        hudOpen={hudOpen} toggleHud={() => setHudOpen(o => !o)}
        coachOpen={coachOpen} toggleCoach={() => setCoachOpen(o => !o)}
        muted={muted} toggleMute={() => setMuted(sound.toggle())}
        hudSummary={compact ? <HudSummary data={hud} expanded={hudExpanded} onToggle={() => setHudExpanded(e => !e)} /> : null}
        hudOverlay={compact && hudOpen && hudExpanded ? (
          <div className="absolute inset-x-2 top-full z-30 mt-1 rounded-2xl border border-white/15 bg-stone-950/95 p-3 shadow-2xl sm:left-auto sm:w-80">
            <HudBody data={hud} showCount={showCount} onToggleCount={() => setShowCount(c => !c)} />
          </div>
        ) : null} />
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
      {settingsOpen ? (
        <SettingsDrawer setup={game.setup} theme={theme} onTheme={setTheme}
          onApply={actions.newTable} onClose={() => setSettingsOpen(false)} />
      ) : null}
      {statsOpen ? (
        <StatsModal stats={stats} onReset={() => setStats(EMPTY_STATS)} onClose={() => setStatsOpen(false)} />
      ) : null}
    </div>
  )
}
