import { useEffect, useState } from 'react'
import { ActionBar } from './components/ActionBar'
import { Table } from './components/Table'
import { TopBar } from './components/TopBar'
import { useGame } from './ui/useGame'
import type { FeltTheme } from './ui/useGame'

const PORTRAIT_QUERY = '(orientation: portrait) and (max-width: 700px)'

function usePortraitCompact() {
  const [match, setMatch] = useState(() => window.matchMedia(PORTRAIT_QUERY).matches)
  useEffect(() => {
    const query = window.matchMedia(PORTRAIT_QUERY)
    const onChange = () => setMatch(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])
  return match
}

export default function App() {
  const game = useGame()
  const portrait = usePortraitCompact()
  const [theme, setTheme] = useState<FeltTheme>('emerald')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [coachOpen, setCoachOpen] = useState(false)

  return (
    <div className="flex h-dvh flex-col bg-[radial-gradient(ellipse_at_top,#17201c,#070a09_70%)]">
      <TopBar theme={theme} setTheme={setTheme} settingsOpen={settingsOpen}
        toggleSettings={() => setSettingsOpen(o => !o)} coachOpen={coachOpen} toggleCoach={() => setCoachOpen(o => !o)}
        setup={game.setup} onNewTable={game.actions.newTable} />
      <main className="relative min-h-0 flex-1">
        <Table state={game.state} display={game.display} configs={game.configs} revealed={game.revealed}
          busy={game.busy} theme={theme} portrait={portrait} />
        {coachOpen ? (
          <aside className="absolute bottom-2 right-2 rounded-xl border border-white/15 bg-black/75 px-3 py-2 text-xs text-stone-300" role="note">
            Odds HUD / Coach — coming in Step 6
          </aside>
        ) : null}
      </main>
      <ActionBar state={game.state} configs={game.configs} busy={game.busy} legal={game.legal}
        humanBet={game.humanBet} humanBalance={game.humanBalance} lastBet={game.lastBet} actions={game.actions} />
    </div>
  )
}
