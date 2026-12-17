import { isGoalView } from '@/api/goal-payload'
import { t as message } from '@/locale'
import type {
  MobileAccountBalance,
  MobileAccountProfile,
  MobileAgentPresetDetail,
  MobileAgentPresetListPayload,
  MobileCommandDescriptor,
  MobileCommandExecutionResult,
  MobileCommandSubmitAttachment,
  MobileConnection,
  MobileFeedbackDeleteResult,
  MobileFeedbackListResult,
  MobileFeedbackPutResult,
  MobileFeedbackRating,
  MobileGoalRef,
  MobileGoalView,
  MobileImageAttachmentPayload,
  MobileJobOutputPayload,
  MobileJobsPayload,
  MobileModelCatalogPayload,
  MobilePromptContent,
  MobileQueuePayload,
  MobileReferencePayload,
  MobileRunningSessionsPayload,
  MobileScheduleCreateRequest,
  MobileScheduleDeleteInactiveResult,
  MobileScheduleEntry,
  MobileScheduleHistoryPage,
  MobileSchedulePatch,
  MobileSessionBootstrapPayload,
  MobileSessionModelsPayload,
  MobileSessionSearchPayload,
  MobileSessionSubscriptionPayload,
  MobileSettingsMutatePayload,
  MobileSettingsNamespaceView,
  MobileSettingsPayload,
  MobileSettingsUpdatePayload,
  MobileSkillDescriptor,
  MobileSubagentCatalogPayload,
  MobileWebProvidersPayload,
  MobileWorkspace,
  MobileWorkspaceFileBytes,
  MobileWorkspaceFilePage,
  PendingInteractionsPayload,
  SessionEventsPayload,
  SessionHistoryPayload,
  SessionListPayload,
} from '@/types/mobile'
import {
  MobileApiError,
  mobileErrorMessage,
  type MobileApiDiagnostic,
  type MobileApiErrorKind,
} from './mobile-api-errors'
import {
  fetchAccountBalance,
  fetchAccountProfile,
  fetchScheduleHistory,
  fetchSchedulesCatalog,
  fetchScheduleView,
  fetchSessionCommands,
  fetchSessionGoal,
  fetchSessionReferences,
  fetchSessionSkills,
  requestCreateGoal,
  requestCreateSchedule,
  requestDeleteInactiveSchedules,
  requestEditSchedule,
  requestMutateGoal,
  requestRunSchedule,
  requestUpdateSchedule,
  type GatewayJsonPoster,
} from './mobile-api-schedules'
import {
  buildRawAttachmentSource,
  isLocalNetworkHost,
  mobileAuthorization,
  normalizeGatewayUrl,
} from './mobile-api-url'
import { postGatewayJson } from './mobile-api-transport'
import type { RequestOptions } from './request'

export {
  isLocalNetworkHost,
  MobileApiError,
  mobileAuthorization,
  mobileErrorMessage,
  normalizeGatewayUrl,
  type MobileApiDiagnostic,
  type MobileApiErrorKind,
}

export { authenticateMobilePassword, redeemMobilePairing, type MobilePasswordLogin } from './mobile-api-auth'

/** Calls only the versioned Mobile Gateway API with a paired-device credential. */
export class MobileApi {
  readonly #connection: MobileConnection
  readonly #options: RequestOptions

  /** @param connection - A desktop-issued device credential and Gateway URL. */
  constructor(connection: MobileConnection, options: RequestOptions = {}) {
    this.#options = options
    this.#connection = {
      ...connection,
      gatewayUrl: normalizeGatewayUrl(connection.gatewayUrl, message('errors.gatewayInvalid')),
    }
  }

  /** Normalized, transport-validated Gateway base URL without a trailing slash. */
  get gatewayUrl(): string {
    return this.#connection.gatewayUrl
  }

  /** Binds read operations to the query or stream generation that owns them. */
  withSignal(signal: AbortSignal): MobileApi {
    return new MobileApi(this.#connection, { ...this.#options, signal })
  }

  /** Loads the sessions shown by the current DSH Web sidebar. */
  listSessions(): Promise<SessionListPayload> {
    return this.#post<SessionListPayload>('/v1/sessions/list', {})
  }

  /** Reads only the running desktop session identifiers needed to establish live subscriptions. */
  runningSessions(): Promise<MobileRunningSessionsPayload> {
    return this.#post<MobileRunningSessionsPayload>('/v1/sessions/running', {})
  }

  /** Searches the desktop-visible user, assistant, and steering message surface. */
  searchSessions(query: string): Promise<MobileSessionSearchPayload> {
    return this.#post<MobileSessionSearchPayload>('/v1/sessions/search', { query })
  }

  /** Loads one durable session-history page from the desktop runtime. */
  sessionHistory(
    sessionId: string,
    options: { beforeSeq?: number; maxMessages?: number } = {},
  ): Promise<SessionHistoryPayload> {
    return this.#post<SessionHistoryPayload>(`/v1/sessions/${encodeURIComponent(sessionId)}/history`, options)
  }

  /** Loads the combined opening state one conversation screen needs in a single round-trip. */
  async sessionBootstrap(
    sessionId: string,
    options: { since?: number; maxMessages?: number } = {},
  ): Promise<MobileSessionBootstrapPayload> {
    const payload = await this.#post<MobileSessionBootstrapPayload>(
      `/v1/sessions/${encodeURIComponent(sessionId)}/bootstrap`,
      options,
    )
    if (payload.goal !== undefined && payload.goal.goal !== null && !isGoalView(payload.goal.goal)) {
      const { goal: _invalidGoal, ...rest } = payload
      return rest
    }
    return payload
  }

  /**
   * Records this conversation as read on the desktop.
   *
   * The Host owns the reading record, so opening the transcript has to tell it; counting
   * the acknowledgement locally would leave the desktop's own unread mark in place.
   *
   * @param sessionId - Conversation the reader opened.
   * @returns The Host's resulting unread flag for that conversation.
   */
  markSessionRead(sessionId: string, read = true): Promise<{ completionUnread: boolean; sessionId: string }> {
    return this.#post('/v1/sessions/read-state', { sessionId, read })
  }

  /**
   * Revokes this phone's own credential on the desktop, for "forget this desktop".
   *
   * Without it the token stays valid on the desktop after the phone deletes it.
   * Gateways before dsh-phone-access 0.1.13 answer 404; the caller ignores that.
   */
  revokeThisDevice(): Promise<{ revoked: boolean }> {
    return this.#post<{ revoked: boolean }>('/v1/devices/self/revoke', {})
  }

  /** Creates a desktop-owned session, optionally in one existing workspace. */
  createSession(
    input: { workspaceId?: string; cwd?: string; agentPreset?: string } = {},
  ): Promise<{ sessionId: string }> {
    return this.#post<{ sessionId: string }>('/v1/sessions/create', input)
  }

  /** Renames one desktop-owned session. */
  renameSession(sessionId: string, title: string): Promise<{ title: string; seq: number }> {
    return this.#post(`/v1/sessions/${encodeURIComponent(sessionId)}/rename`, { title })
  }

  /** Forks one desktop-owned session at an optional durable event sequence. */
  forkSession(sessionId: string, atSeq?: number): Promise<{ sessionId: string }> {
    return this.#post(`/v1/sessions/${encodeURIComponent(sessionId)}/fork`, {
      ...(atSeq === undefined ? {} : { atSeq }),
    })
  }

  /** Archives one desktop-owned session through the workspace service. */
  archiveSession(sessionId: string): Promise<{ archivedSessionIds: string[] }> {
    return this.#post(`/v1/sessions/${encodeURIComponent(sessionId)}/archive`, {})
  }

  /** Builds an authenticated streaming HTTP image source for `expo-image` native disk caching. */
  rawAttachmentSource(sessionId: string, attachmentId: string): ReturnType<typeof buildRawAttachmentSource> {
    return buildRawAttachmentSource(this.#connection, sessionId, attachmentId)
  }

  /** Reads one durable image only after the desktop proves the current session references it. */
  readAttachment(sessionId: string, attachmentId: string): Promise<MobileImageAttachmentPayload> {
    return this.#post(
      `/v1/sessions/${encodeURIComponent(sessionId)}/attachments/${encodeURIComponent(attachmentId)}`,
      {},
    )
  }

  /** Renames one desktop-owned workspace without changing its directory path. */
  renameWorkspace(workspaceId: string, title: string): Promise<{ workspace: unknown }> {
    return this.#post(`/v1/workspaces/${encodeURIComponent(workspaceId)}/rename`, { title })
  }

  /** Registers a desktop directory path as a workspace when the gateway permits full access. */
  createWorkspace(path: string): Promise<{ created: boolean; workspace: MobileWorkspace }> {
    return this.#post('/v1/workspaces/create', { path })
  }

  /** Reorders one workspace before another workspace, or to the end when `beforeWorkspaceId` is omitted. */
  reorderWorkspace(workspaceId: string, beforeWorkspaceId?: string): Promise<{ workspaceIds: string[] }> {
    return this.#post('/v1/workspaces/reorder', {
      workspaceId,
      ...(beforeWorkspaceId === undefined ? {} : { beforeWorkspaceId }),
    })
  }

  /** Reorders one session inside a workspace, or to the end when `beforeSessionId` is omitted. */
  reorderWorkspaceSession(
    workspaceId: string,
    sessionId: string,
    beforeSessionId?: string,
  ): Promise<{ workspace: MobileWorkspace }> {
    return this.#post(`/v1/workspaces/${encodeURIComponent(workspaceId)}/sessions/reorder`, {
      sessionId,
      ...(beforeSessionId === undefined ? {} : { beforeSessionId }),
    })
  }

  /** Removes one desktop workspace registration while preserving its directory and session logs. */
  deleteWorkspace(workspaceId: string): Promise<{ deleted: true }> {
    return this.#post(`/v1/workspaces/${encodeURIComponent(workspaceId)}/delete`, {})
  }

  /** Reads the desktop mux-derived pending inbox snapshot for one session. */
  sessionQueue(sessionId: string): Promise<MobileQueuePayload> {
    return this.#post<MobileQueuePayload>(`/v1/sessions/${encodeURIComponent(sessionId)}/queue`, {})
  }

  /** Reads the host-owned background-job snapshot for one desktop session. */
  sessionJobs(sessionId: string): Promise<MobileJobsPayload> {
    return this.#post<MobileJobsPayload>(`/v1/sessions/${encodeURIComponent(sessionId)}/jobs`, {})
  }

  /** Lists direct desktop-owned subagent sessions without activating either agent. */
  subagents(sessionId: string): Promise<MobileSubagentCatalogPayload> {
    return this.#post<MobileSubagentCatalogPayload>(`/v1/sessions/${encodeURIComponent(sessionId)}/subagents`, {})
  }

  /** Reads the desktop's signed-in account profile, or null while signed out. */
  accountProfile(): Promise<MobileAccountProfile | null> {
    return fetchAccountProfile(this.#poster)
  }

  /** Reads the desktop's account wallets, or null while signed out. */
  accountBalance(): Promise<MobileAccountBalance | null> {
    return fetchAccountBalance(this.#poster)
  }

  /** Reads the slash commands the desktop publishes for one session. */
  commands(sessionId: string): Promise<MobileCommandDescriptor[]> {
    return fetchSessionCommands(this.#poster, sessionId)
  }

  /** Reads the user-invocable skills the desktop publishes for one session. */
  sessionSkills(sessionId: string): Promise<MobileSkillDescriptor[]> {
    return fetchSessionSkills(this.#poster, sessionId)
  }

  /** Reads the workspace paths and other Sessions the `@` menu can complete for one query. */
  sessionReferences(sessionId: string, query: string): Promise<MobileReferencePayload> {
    return fetchSessionReferences(this.#poster, sessionId, query)
  }

  /** Reads a direct child transcript through the desktop subagent authority. */
  subagentHistory(
    parentSessionId: string,
    childSessionId: string,
    mode: 'one-shot' | 'continuable',
  ): Promise<SessionHistoryPayload> {
    return this.#post<SessionHistoryPayload>(
      `/v1/sessions/${encodeURIComponent(parentSessionId)}/subagents/${encodeURIComponent(childSessionId)}/history`,
      { mode },
    )
  }

  /** Queues native text and image content through the desktop's direct-parent subagent authority. */
  sendSubagentMessage(
    parentSessionId: string,
    childSessionId: string,
    content: MobilePromptContent,
  ): Promise<{ messageId: string }> {
    return this.#post(
      `/v1/sessions/${encodeURIComponent(parentSessionId)}/subagents/${encodeURIComponent(childSessionId)}/messages`,
      { mode: 'continuable', content },
    )
  }

  /** Requests interruption of a continuable child turn; acceptance does not imply immediate quiescence. */
  interruptSubagent(parentSessionId: string, childSessionId: string): Promise<{ accepted: true }> {
    return this.#post(
      `/v1/sessions/${encodeURIComponent(parentSessionId)}/subagents/${encodeURIComponent(childSessionId)}/interrupt`,
      { mode: 'continuable' },
    )
  }

  unarchiveSession(sessionId: string): Promise<unknown> {
    return this.#post(`/v1/sessions/${encodeURIComponent(sessionId)}/unarchive`, {})
  }

  schedules(): Promise<{ items: MobileScheduleEntry[] }> {
    return fetchSchedulesCatalog(this.#poster)
  }

  createSchedule(request: MobileScheduleCreateRequest): Promise<void> {
    return requestCreateSchedule(this.#poster, request)
  }

  deleteInactiveSchedules(): Promise<MobileScheduleDeleteInactiveResult> {
    return requestDeleteInactiveSchedules(this.#poster)
  }

  updateSchedule(task: MobileScheduleEntry, action: 'pause' | 'resume' | 'delete'): Promise<void> {
    return requestUpdateSchedule(this.#poster, task, action)
  }

  viewSchedule(id: string): Promise<MobileScheduleEntry> {
    return fetchScheduleView(this.#poster, id)
  }

  scheduleHistory(id: string, request: { limit: number; before?: string }): Promise<MobileScheduleHistoryPage> {
    return fetchScheduleHistory(this.#poster, id, request)
  }

  runSchedule(id: string): Promise<MobileScheduleEntry> {
    return requestRunSchedule(this.#poster, id)
  }

  editSchedule(id: string, patch: MobileSchedulePatch, expectedUpdatedAt: string | null): Promise<MobileScheduleEntry> {
    return requestEditSchedule(this.#poster, id, patch, expectedUpdatedAt)
  }

  sessionGoal(sessionId: string): Promise<{ goal: MobileGoalView | null }> {
    return fetchSessionGoal(this.#poster, sessionId)
  }

  createGoal(sessionId: string, objective: string): Promise<{ ref: MobileGoalRef }> {
    return requestCreateGoal(this.#poster, sessionId, objective)
  }

  mutateGoal(
    sessionId: string,
    action: 'edit' | 'pause' | 'resume' | 'clear',
    ref: MobileGoalRef,
    input: { objective?: string } = {},
  ): Promise<MobileGoalView | MobileGoalRef> {
    return requestMutateGoal(this.#poster, sessionId, action, ref, input)
  }

  /** Updates one queued prompt using an existing DSH queue action. */
  updateQueue(sessionId: string, itemId: string, action: Record<string, unknown>): Promise<{ accepted: true }> {
    return this.#post(`/v1/sessions/${encodeURIComponent(sessionId)}/queue/${encodeURIComponent(itemId)}`, { action })
  }

  /** Polls new session events and derives the current status. */
  sessionEvents(sessionId: string, since: number): Promise<SessionEventsPayload> {
    return this.#post<SessionEventsPayload>(`/v1/sessions/${encodeURIComponent(sessionId)}/events`, { since })
  }

  /** Creates one session-scoped snapshot lease before the live stream may deliver newer events. */
  createSessionSubscription(sessionId: string, lastSeenSeq: number): Promise<MobileSessionSubscriptionPayload> {
    return this.#post<MobileSessionSubscriptionPayload>(`/v1/sessions/${encodeURIComponent(sessionId)}/subscriptions`, {
      lastSeenSeq,
    })
  }

  /** Creates one subagent-scoped snapshot lease so live SSE events stream into the child view. */
  createSubagentSubscription(
    parentSessionId: string,
    childSessionId: string,
    mode: 'one-shot' | 'continuable',
    lastSeenSeq: number,
  ): Promise<MobileSessionSubscriptionPayload> {
    return this.#post<MobileSessionSubscriptionPayload>(
      `/v1/sessions/${encodeURIComponent(parentSessionId)}/subagents/${encodeURIComponent(childSessionId)}/subscriptions`,
      { mode, lastSeenSeq },
    )
  }

  /** Reads one line-bounded UTF-8 page from a session deliverable, workspace file, or spill file. */
  readSessionFile(
    sessionId: string,
    path: string,
    range: { offset?: number; limit?: number } = {},
  ): Promise<MobileWorkspaceFilePage> {
    return this.#post<MobileWorkspaceFilePage>(`/v1/sessions/${encodeURIComponent(sessionId)}/files/read`, {
      path,
      ...(range.offset === undefined ? {} : { offset: range.offset }),
      ...(range.limit === undefined ? {} : { limit: range.limit }),
    })
  }

  /** Downloads base64-encoded binary bytes for sharing or QuickLook preview. */
  readSessionFileBytes(
    sessionId: string,
    path: string,
    options: { offset?: number; maxBytes?: number } = {},
  ): Promise<MobileWorkspaceFileBytes> {
    return this.#post<MobileWorkspaceFileBytes>(`/v1/sessions/${encodeURIComponent(sessionId)}/files/bytes`, {
      path,
      ...(options.offset === undefined ? {} : { offset: options.offset }),
      ...(options.maxBytes === undefined ? {} : { maxBytes: options.maxBytes }),
    })
  }

  /** Reads retained stdout/stderr output chunks of one background job. */
  readJobOutput(sessionId: string, jobId: string, from?: number): Promise<MobileJobOutputPayload> {
    return this.#post<MobileJobOutputPayload>(
      `/v1/sessions/${encodeURIComponent(sessionId)}/jobs/${encodeURIComponent(jobId)}/output`,
      from === undefined ? {} : { from },
    )
  }

  /** Terminates one running or queued background job owned by a desktop session. */
  killJob(sessionId: string, jobId: string): Promise<unknown> {
    return this.#post<unknown>(
      `/v1/sessions/${encodeURIComponent(sessionId)}/jobs/${encodeURIComponent(jobId)}/kill`,
      {},
    )
  }

  /** Lists search and fetch providers exposed by the desktop web tool seam. */
  listWebProviders(): Promise<MobileWebProvidersPayload> {
    return this.#post<MobileWebProvidersPayload>('/v1/settings/web-providers', {})
  }

  /** Confirms that the native cache committed one subscription snapshot and may now receive its buffered events. */
  activateSessionSubscription(
    subscriptionId: string,
    activationToken: string,
    appliedSnapshotSeq: number,
  ): Promise<{ activated: true }> {
    return this.#post<{ activated: true }>(`/v1/subscriptions/${encodeURIComponent(subscriptionId)}/activate`, {
      activationToken,
      appliedSnapshotSeq,
    })
  }

  /** Reads only the current approval and question requests for one DSH session. */
  pendingInteractions(sessionId: string): Promise<PendingInteractionsPayload> {
    return this.#post<PendingInteractionsPayload>(`/v1/sessions/${encodeURIComponent(sessionId)}/interactions`, {})
  }

  /** Sends a correlated response to a pending DSH interaction. */
  respondToInteraction(rpcId: string, result: unknown): Promise<unknown> {
    return this.#post('/v1/interactions/respond', { rpcId, result })
  }

  /** Holds a timed interaction deadline open while the user reviews it on mobile. */
  holdInteraction(rpcId: string): Promise<{ held?: boolean }> {
    return this.#post('/v1/interactions/hold', { rpcId })
  }

  /** Queues native text and image content in the selected desktop-owned session. */
  sendMessage(sessionId: string, content: MobilePromptContent, mode?: 'queue' | 'steer'): Promise<unknown> {
    return this.#post(`/v1/sessions/${encodeURIComponent(sessionId)}/messages`, {
      content,
      ...(mode === undefined ? {} : { mode }),
    })
  }

  /** Adjudicates a leading slash command on the desktop; unregistered names return `{ executed: false }`. */
  executeCommand(
    sessionId: string,
    line: string,
    attachments?: readonly MobileCommandSubmitAttachment[],
  ): Promise<MobileCommandExecutionResult> {
    return this.#post(`/v1/sessions/${encodeURIComponent(sessionId)}/commands/execute`, {
      line,
      ...(attachments === undefined || attachments.length === 0 ? {} : { attachments }),
    })
  }

  /** Requests empty-content continuation of a failed or max-tokens turn when `continuationSeq` is active. */
  continueSession(sessionId: string): Promise<{ accepted: boolean }> {
    return this.#post(`/v1/sessions/${encodeURIComponent(sessionId)}/continue`, {})
  }

  /** Requests cancellation of the selected DSH session. */
  cancelSession(sessionId: string): Promise<unknown> {
    return this.#post(`/v1/sessions/${encodeURIComponent(sessionId)}/cancel`, {})
  }

  /** Pins or unpins one session; the Host answers with the complete pinned set. */
  pinSession(sessionId: string, pinned: boolean): Promise<unknown> {
    return this.#post(`/v1/sessions/${encodeURIComponent(sessionId)}/${pinned ? 'pin' : 'unpin'}`, {})
  }

  /** Reads redacted settings namespaces supported by the desktop runtime. */
  settingsDescribe(): Promise<MobileSettingsPayload> {
    return this.#post<MobileSettingsPayload>('/v1/settings/describe', {})
  }

  /** Updates one mobile-safe settings namespace through the desktop settings seam. */
  settingsUpdate(request: MobileSettingsUpdatePayload): Promise<MobileSettingsNamespaceView> {
    return this.#post<MobileSettingsNamespaceView>('/v1/settings/update', request)
  }

  /** Applies path-addressed edits without replacing redacted secret fields. */
  settingsMutate(request: MobileSettingsMutatePayload): Promise<MobileSettingsNamespaceView> {
    return this.#post<MobileSettingsNamespaceView>('/v1/settings/mutate', request)
  }

  /** Reads the desktop provider directory for the model settings view. */
  llmProviders(): Promise<{
    providers: Array<{
      provider: string
      displayName: string
      settingsNs: string
      settingsPath: string[]
      active: boolean
      declared?: boolean
    }>
  }> {
    return this.#post('/v1/llm/providers', {})
  }

  /** Reads the host-scoped model catalog for provider/model pickers. */
  llmModels(): Promise<MobileModelCatalogPayload> {
    return this.#post<MobileModelCatalogPayload>('/v1/llm/models', {})
  }

  /** Reads the exact model selection and catalog for one session. */
  sessionModels(sessionId: string): Promise<MobileSessionModelsPayload> {
    return this.#post<MobileSessionModelsPayload>(`/v1/sessions/${encodeURIComponent(sessionId)}/models`, {})
  }

  /** Selects a model route; the desktop API records the selection in the session log. */
  selectSessionModel(
    sessionId: string,
    selection: { provider: string; model: string; reasoningEffort?: string },
  ): Promise<{ selected: MobileSessionModelsPayload['current'] }> {
    return this.#post(`/v1/sessions/${encodeURIComponent(sessionId)}/model`, selection)
  }

  /** Lists Agent presets available for new or still-blank sessions. */
  agentPresets(): Promise<MobileAgentPresetListPayload> {
    return this.#post<MobileAgentPresetListPayload>('/v1/agent-presets/list', {})
  }

  /** Reads one preset composition for a read-only mobile detail view. */
  agentPreset(agentPreset: string): Promise<MobileAgentPresetDetail> {
    return this.#post<MobileAgentPresetDetail>('/v1/agent-presets/read', { agentPreset })
  }

  /** Selects an Agent preset; the desktop API appends the durable selection event. */
  selectSessionPreset(sessionId: string, agentPreset: string): Promise<{ agentPreset: string }> {
    return this.#post(`/v1/sessions/${encodeURIComponent(sessionId)}/agent-preset`, { agentPreset })
  }

  /** Reads all desktop-committed feedback for one session, in first-creation order. */
  listFeedback(sessionId: string): Promise<MobileFeedbackListResult> {
    return this.#post<MobileFeedbackListResult>(`/v1/sessions/${encodeURIComponent(sessionId)}/feedback/list`, {
      sessionId,
    })
  }

  /** Creates or replaces feedback for one assistant message with the observed version token. */
  putFeedback(
    sessionId: string,
    messageId: string,
    rating: MobileFeedbackRating,
    options: { note?: string; ifVersion: string | null },
  ): Promise<MobileFeedbackPutResult> {
    return this.#post<MobileFeedbackPutResult>(`/v1/sessions/${encodeURIComponent(sessionId)}/feedback/put`, {
      sessionId,
      messageId,
      rating,
      ...(options.note === undefined ? {} : { note: options.note }),
      ifVersion: options.ifVersion,
    })
  }

  /** Deletes feedback for one assistant message after observing its current version. */
  deleteFeedback(sessionId: string, messageId: string, ifVersion: string): Promise<MobileFeedbackDeleteResult> {
    return this.#post<MobileFeedbackDeleteResult>(`/v1/sessions/${encodeURIComponent(sessionId)}/feedback/delete`, {
      sessionId,
      messageId,
      ifVersion,
    })
  }

  readonly #poster: GatewayJsonPoster = <T>(path: string, body: object): Promise<T> => this.#post<T>(path, body)

  #post<T>(path: string, body: object): Promise<T> {
    return postGatewayJson<T>(this.#connection, path, body, this.#options)
  }
}
