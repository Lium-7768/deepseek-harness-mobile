import { isGoalRef, isGoalView } from '@/api/goal-payload'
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
  createError,
  MobileApiError,
  mobileErrorMessage,
  type MobileApiDiagnostic,
  type MobileApiErrorKind,
} from './mobile-api-errors'
import {
  accountClientMetadata,
  isAccountProfile,
  isAccountWallet,
  isCommandDescriptor,
  isRecord,
  isReferenceFile,
  isReferenceSession,
  isScheduleEntry,
  isScheduleHistoryPage,
  isSkillDescriptor,
} from './mobile-api-guards'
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
  async accountProfile(): Promise<MobileAccountProfile | null> {
    const result = await this.#post<unknown>('/v1/account/profile', { client: accountClientMetadata() })
    if (result === null) return null
    if (!isAccountProfile(result)) throw createError('protocol', message('errors.responseInvalid'))
    return { avatarUrl: result.avatarUrl ?? null, contact: result.contact, name: result.name }
  }

  /** Reads the desktop's account wallets, or null while signed out. */
  async accountBalance(): Promise<MobileAccountBalance | null> {
    const result = await this.#post<unknown>('/v1/account/balance', { client: accountClientMetadata() })
    if (result === null) return null
    if (!isRecord(result) || !Array.isArray(result.wallets) || !result.wallets.every(isAccountWallet))
      throw createError('protocol', message('errors.responseInvalid'))
    return {
      bonusWallets: Array.isArray(result.bonusWallets) ? result.bonusWallets.filter(isAccountWallet) : [],
      wallets: result.wallets,
    }
  }

  /** Reads the slash commands the desktop publishes for one session. */
  async commands(sessionId: string): Promise<MobileCommandDescriptor[]> {
    const result = await this.#post<unknown>(`/v1/sessions/${encodeURIComponent(sessionId)}/commands`, {})
    if (!isRecord(result) || !Array.isArray(result.items) || !result.items.every(isCommandDescriptor))
      throw createError('protocol', message('errors.responseInvalid'))
    return result.items
  }

  /** Reads the user-invocable skills the desktop publishes for one session. */
  async sessionSkills(sessionId: string): Promise<MobileSkillDescriptor[]> {
    const result = await this.#post<unknown>(`/v1/sessions/${encodeURIComponent(sessionId)}/skills`, {})
    if (!isRecord(result) || !Array.isArray(result.skills) || !result.skills.every(isSkillDescriptor))
      throw createError('protocol', message('errors.responseInvalid'))
    return result.skills
  }

  /** Reads the workspace paths and other Sessions the `@` menu can complete for one query. */
  async sessionReferences(sessionId: string, query: string): Promise<MobileReferencePayload> {
    const result = await this.#post<unknown>(`/v1/sessions/${encodeURIComponent(sessionId)}/references`, { query })
    if (
      !isRecord(result) ||
      !Array.isArray(result.files) ||
      !result.files.every(isReferenceFile) ||
      !Array.isArray(result.sessions) ||
      !result.sessions.every(isReferenceSession)
    )
      throw createError('protocol', message('errors.responseInvalid'))
    return { files: result.files, sessions: result.sessions }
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
      {
        mode: 'continuable',
        content,
      },
    )
  }

  /** Requests interruption of a continuable child turn; acceptance does not imply immediate quiescence. */
  interruptSubagent(parentSessionId: string, childSessionId: string): Promise<{ accepted: true }> {
    return this.#post(
      `/v1/sessions/${encodeURIComponent(parentSessionId)}/subagents/${encodeURIComponent(childSessionId)}/interrupt`,
      {
        mode: 'continuable',
      },
    )
  }

  unarchiveSession(sessionId: string): Promise<unknown> {
    return this.#post(`/v1/sessions/${encodeURIComponent(sessionId)}/unarchive`, {})
  }

  async schedules(): Promise<{ items: import('@/types/mobile').MobileScheduleEntry[] }> {
    let result: unknown
    try {
      result = await this.#post('/v1/schedules/catalog', {})
    } catch (error) {
      if (
        error instanceof MobileApiError &&
        ((error.diagnostic.status === 404 && error.diagnostic.code === 'not-found') ||
          error.diagnostic.code === 'schedule-unsupported')
      )
        throw createError(
          'unsupported',
          message('schedule.unsupported'),
          {
            code: error.diagnostic.code,
            status: error.diagnostic.status,
            rawMessage: error.diagnostic.rawMessage,
          },
          false,
        )
      throw error
    }
    if (!isRecord(result) || !Array.isArray(result.items) || !result.items.every(isScheduleEntry))
      throw createError('protocol', message('errors.responseInvalid'))
    return { items: result.items }
  }

  /**
   * Creates one automation through the gateway, which forwards the Host's own
   * create request: the phone validates only what a form can know (a title, an
   * instruction, a timing rule) and lets the Host judge the rest.
   */
  async createSchedule(request: MobileScheduleCreateRequest): Promise<void> {
    const result = await this.#post<unknown>('/v1/schedules/create', { request })
    if (!isRecord(result)) throw createError('protocol', message('errors.responseInvalid'))
  }

  /** Removes all ended automation tasks through the desktop's atomic batch operation. */
  async deleteInactiveSchedules(): Promise<MobileScheduleDeleteInactiveResult> {
    const result = await this.#post<unknown>('/v1/schedules/delete-inactive', {})
    if (
      !isRecord(result) ||
      typeof result.deleted !== 'number' ||
      !Number.isSafeInteger(result.deleted) ||
      result.deleted < 0
    )
      throw createError('protocol', message('errors.responseInvalid'))
    return { deleted: result.deleted }
  }

  async updateSchedule(task: MobileScheduleEntry, action: 'pause' | 'resume' | 'delete'): Promise<void> {
    const result = await this.#post<unknown>(`/v1/schedules/${encodeURIComponent(task.id)}/${action}`, {
      expectedUpdatedAt: task.updatedAt ?? null,
    })
    if (!isRecord(result)) throw createError('protocol', message('errors.responseInvalid'))
    if (result.code === 'schedule_conflict')
      throw createError('schedule-conflict', message('schedule.conflict'), { code: result.code }, false)
    if (result.code === 'schedule_not_found')
      throw createError('schedule-not-found', message('schedule.notFound'), { code: result.code }, false)
    if (result.code !== undefined) throw createError('protocol', message('errors.responseInvalid'))
  }

  /** Reads the latest authoritative state of one desktop-owned automation task. */
  async viewSchedule(id: string): Promise<MobileScheduleEntry> {
    const result = await this.#post<unknown>(`/v1/schedules/${encodeURIComponent(id)}/view`, {})
    if (!isRecord(result)) throw createError('protocol', message('errors.responseInvalid'))
    if (result.code === 'schedule_not_found')
      throw createError('schedule-not-found', message('schedule.notFound'), { code: result.code }, false)
    if (!isScheduleEntry(result)) throw createError('protocol', message('errors.responseInvalid'))
    return result
  }

  /** Reads one newest-first page of saved delivery records for an automation task. */
  async scheduleHistory(id: string, request: { limit: number; before?: string }): Promise<MobileScheduleHistoryPage> {
    const result = await this.#post<unknown>(`/v1/schedules/${encodeURIComponent(id)}/history`, {
      request: {
        limit: request.limit,
        ...(request.before === undefined ? {} : { before: request.before }),
      },
    })
    if (!isRecord(result)) throw createError('protocol', message('errors.responseInvalid'))
    if (result.code === 'schedule_not_found')
      throw createError('schedule-not-found', message('schedule.notFound'), { code: result.code }, false)
    if (result.code === 'delivery_cursor_not_found')
      throw createError('schedule-conflict', message('schedule.deliveryUnavailable'), { code: result.code }, false)
    if (!isScheduleHistoryPage(result)) throw createError('protocol', message('errors.responseInvalid'))
    return result
  }

  /** Queues an immediate manual run for an automation task. */
  async runSchedule(id: string): Promise<MobileScheduleEntry> {
    const result = await this.#post<unknown>(`/v1/schedules/${encodeURIComponent(id)}/run`, {})
    if (!isRecord(result)) throw createError('protocol', message('errors.responseInvalid'))
    if (result.code === 'schedule_not_found')
      throw createError('schedule-not-found', message('schedule.notFound'), { code: result.code }, false)
    if (result.code === 'schedule_execution_pending')
      throw createError('schedule-conflict', message('schedule.runExecutionPending'), { code: result.code }, false)
    if (!isScheduleEntry(result)) throw createError('protocol', message('errors.responseInvalid'))
    return result
  }

  /** Applies an atomic edit patch to one automation task with optimistic CAS checking. */
  async editSchedule(
    id: string,
    patch: MobileSchedulePatch,
    expectedUpdatedAt: string | null,
  ): Promise<MobileScheduleEntry> {
    let result: unknown
    try {
      result = await this.#post<unknown>(`/v1/schedules/${encodeURIComponent(id)}/edit`, {
        expectedUpdatedAt,
        patch,
      })
    } catch (error) {
      if (
        error instanceof MobileApiError &&
        ((error.diagnostic.status === 404 && error.diagnostic.code === 'not-found') ||
          error.diagnostic.code === 'schedule-unsupported')
      )
        throw createError(
          'unsupported',
          message('schedule.detailEditUnsupported'),
          {
            code: error.diagnostic.code,
            status: error.diagnostic.status,
            rawMessage: error.diagnostic.rawMessage,
          },
          false,
        )
      throw error
    }
    if (!isRecord(result)) throw createError('protocol', message('errors.responseInvalid'))
    if (result.code === 'schedule_conflict')
      throw createError('schedule-conflict', message('schedule.conflict'), { code: result.code }, false)
    if (result.code === 'schedule_not_found')
      throw createError('schedule-not-found', message('schedule.notFound'), { code: result.code }, false)
    if (!isScheduleEntry(result)) throw createError('protocol', message('errors.responseInvalid'))
    return result
  }

  /** Reads live Goal activation, which is deliberately absent from durable projections. */
  async sessionGoal(sessionId: string): Promise<{ goal: MobileGoalView | null }> {
    const result = await this.#post<unknown>(`/v1/sessions/${encodeURIComponent(sessionId)}/goal/read`, {})
    if (!isRecord(result) || (result.goal !== null && !isGoalView(result.goal)))
      throw createError('protocol', message('errors.responseInvalid'))
    return { goal: result.goal }
  }

  async createGoal(sessionId: string, objective: string): Promise<{ ref: MobileGoalRef }> {
    const result = await this.#post<unknown>(`/v1/sessions/${encodeURIComponent(sessionId)}/goal/create`, { objective })
    if (!isRecord(result) || !isGoalRef(result.ref)) throw createError('protocol', message('errors.responseInvalid'))
    return { ref: result.ref }
  }

  /** Applies one desktop Goal mutation using the projection's current CAS reference. */
  async mutateGoal(
    sessionId: string,
    action: 'edit' | 'pause' | 'resume' | 'clear',
    ref: MobileGoalRef,
    input: { objective?: string } = {},
  ): Promise<MobileGoalView | MobileGoalRef> {
    const result = await this.#post<unknown>(`/v1/sessions/${encodeURIComponent(sessionId)}/goal/${action}`, {
      ref,
      ...input,
    })
    if (isGoalView(result)) return result
    if (isRecord(result) && !('phase' in result) && isGoalRef(result)) return result
    throw createError('protocol', message('errors.responseInvalid'))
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

  #post<T>(path: string, body: object): Promise<T> {
    return postGatewayJson<T>(this.#connection, path, body, this.#options)
  }
}
