export interface TourStep {
  id: string
  title: string
  body: string
  target: string
}

export interface TourState {
  completed: boolean
  dismissed: boolean
  updatedAt: number
}

export const TOURS_KEY = 'jssandbox:tours.v1'

export const TOUR_STEPS: TourStep[] = [
  {
    id: 'editor',
    title: 'Write your snippet',
    body: 'Type JavaScript, TypeScript, JSX or TSX here. Tabs keep independent code, runtime and output. Changes are saved locally and recovered after a crash.',
    target: '.monaco-editor'
  },
  {
    id: 'run',
    title: 'Run and stop',
    body: 'Click Run or press Ctrl/Cmd+Enter. Auto-run can re-run while you type, and Stop cancels a runaway snippet.',
    target: '.run-button'
  },
  {
    id: 'console',
    title: 'Console, timeline, tests and benchmarks',
    body: 'Switch between Console, Timeline, Tests and Bench output. Filter and pin logs, group repeats, review snapshots and inspect errors with the offline explainer.',
    target: '.console-toolbar'
  },
  {
    id: 'history',
    title: 'Run Time Machine',
    body: 'Open Run history to inspect earlier runs, diff two runs, restore code/output, pin important results and re-check regression pins.',
    target: 'button[aria-label="Run history"]'
  },
  {
    id: 'assistant',
    title: 'AI assistant with privacy guard',
    body: 'Explain a run or fix an error from the console. Secrets are redacted before sending, every patch is shown as a diff and fixes are rerun to verify.',
    target: 'button[aria-label="AI assistant"]'
  },
  {
    id: 'palette',
    title: 'Command palette and sharing',
    body: 'Press Ctrl/Cmd+Shift+P or F1 for every command: export bug capsules, standalone HTML or embeds, copy a run as Markdown, back up data and more.',
    target: '.menu-trigger'
  }
]

export function createTourState(completed: boolean): TourState {
  return { completed, dismissed: !completed, updatedAt: Date.now() }
}

export function readTourState(raw: string | null | undefined): TourState {
  if (!raw) return { completed: false, dismissed: false, updatedAt: 0 }
  try {
    const parsed = JSON.parse(raw) as Partial<TourState>
    return {
      completed: parsed.completed === true,
      dismissed: parsed.dismissed === true,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0
    }
  } catch {
    return { completed: false, dismissed: false, updatedAt: 0 }
  }
}

export function shouldAutoStartTour(
  raw: string | null | undefined,
  hasPriorData: boolean
): boolean {
  if (hasPriorData) return false
  const state = readTourState(raw)
  return !state.completed && !state.dismissed
}

export function moveTourStep(index: number, delta: number, total: number): number {
  if (total <= 0) return 0
  return Math.max(0, Math.min(total - 1, Math.round(index + delta)))
}
