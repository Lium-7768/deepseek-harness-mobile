/**
 * Pure state resolution for conversation loading and session-switch transitions.
 *
 * Separates three distinct visual states when moving between sessions:
 * - `skeleton`: initial transcript read with no cached rows on screen yet.
 * - `syncing`: cached transcript is visible immediately while background refresh or switch transition runs.
 * - `starter`: transcript read settled empty for a non-running blank session.
 * - `ready`: transcript is present and idle.
 */
export type SessionCanvasLoadingMode = 'skeleton' | 'syncing' | 'starter' | 'ready'

export interface SessionLoadingInput {
  readonly bootstrapPending: boolean
  readonly entryCount: number
  readonly eventsFetching: boolean
  readonly historyError: boolean
  readonly historyFetching: boolean
  readonly historyPending: boolean
  readonly manualRefreshing: boolean
  readonly running: boolean
  readonly switchTransitioning: boolean
}

/**
 * Resolves the active loading presentation for a session canvas.
 *
 * @param input - Query and transition flags for the active session.
 * @returns Which loading/empty mode the session canvas should display.
 */
export function resolveSessionLoadingMode(input: SessionLoadingInput): SessionCanvasLoadingMode {
  const initialPending =
    input.entryCount === 0 &&
    !input.historyError &&
    (input.bootstrapPending || input.historyPending || (input.historyFetching && !input.manualRefreshing))
  if (initialPending) return 'skeleton'

  if (input.entryCount === 0 && !input.historyPending && !input.bootstrapPending && !input.running) return 'starter'

  const backgroundSyncing =
    input.entryCount > 0 &&
    !input.manualRefreshing &&
    (input.switchTransitioning || input.bootstrapPending || input.historyFetching || input.eventsFetching)
  if (backgroundSyncing) return 'syncing'

  return 'ready'
}
