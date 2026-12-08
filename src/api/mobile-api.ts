import appConfig from '../../app.json'
import { format, t as message } from '@/locale'
import { isGoalRef, isGoalView } from '@/api/goal-payload'
import type {
  MobileAgentPresetDetail,
  MobileAgentPresetListPayload,
  MobileAccountBalance,
  MobileAccountProfile,
  MobileAccountWallet,
  MobileCommandDescriptor,
  MobileCommandExecutionResult,
  MobileCommandSubmitAttachment,
  MobileConnection,
  MobileFeedbackDeleteResult,
  MobileFeedbackListResult,
  MobileFeedbackPutResult,
  MobileFeedbackRating,
  MobileGatewayFault,
  MobileGoalRef,
  MobileGoalView,
  MobileImageAttachmentPayload,
  MobileJobsPayload,
  MobileModelCatalogPayload,
  MobilePairingCredential,
  MobilePairingQrPayload,
  MobilePromptContent,
  MobileQueuePayload,
  MobileScheduleCreateRequest,
  MobileScheduleDeleteInactiveResult,
  MobileScheduleDeliveryReceipt,
  MobileScheduleDeliveryRecord,
  MobileScheduleEntry,
  MobileScheduleHistoryPage,
  MobileSchedulePatch,
  MobileReferenceFileCandidate,
  MobileReferencePayload,
  MobileReferenceSessionCandidate,
  MobileRunningSessionsPayload,
  MobileSessionModelsPayload,
  MobileSessionSearchPayload,
  MobileJobOutputPayload,
  MobileSessionSubscriptionPayload,
  MobileWebProvidersPayload,
  MobileWorkspaceFileBytes,
  MobileWorkspaceFilePage,
  MobileSkillDescriptor,
  MobileSettingsMutatePayload,
  MobileSettingsNamespaceView,
  MobileSettingsPayload,
  MobileSettingsUpdatePayload,
  MobileSubagentCatalogPayload,
  MobileWorkspace,
  PendingInteractionsPayload,
  SessionEventsPayload,
  MobileSessionBootstrapPayload,
  SessionHistoryPayload,
  SessionListPayload,
} from '@/types/mobile'
import { RequestCancelledError, RequestTimeoutError, requestJson, type RequestOptions } from './request'

interface GatewayEnvelope<T> {
  contractVersion: 1
  data: T
}

export type MobileApiErrorKind =
  | 'network'
  | 'timeout'
  | 'credentials'
  | 'pairing-invalid'
  | 'session-not-found'
  | 'desktop-unavailable'
  | 'model-unavailable'
  | 'agent-preset-locked'
  | 'agent-preset-not-found'
  | 'agent-preset-invalid'
  | 'settings-rejected'
  | 'settings-conflict'
  | 'schedule-conflict'
  | 'schedule-not-found'
  | 'unsupported'
  | 'protocol'
  | 'http'
  | 'unknown'

export interface MobileApiDiagnostic {
  kind: MobileApiErrorKind
  code?: string
  status?: number
  rawMessage?: string
}

/** Carries stable Chinese UI text separately from gateway and network diagnostics. */
export class MobileApiError extends Error {
  readonly kind: MobileApiErrorKind
  readonly userMessage: string
  readonly diagnostic: MobileApiDiagnostic

  /**
   * @param kind - Stable category used for diagnostics and UI policy.
   * @param userMessage - Chinese text safe for direct user presentation.
   * @param diagnostic - Original gateway or network details for diagnostics.
   */
  constructor(kind: MobileApiErrorKind, userMessage: string, diagnostic: Omit<MobileApiDiagnostic, 'kind'> = {}) {
    super(userMessage)
    this.name = 'MobileApiError'
    this.kind = kind
    this.userMessage = userMessage
    this.diagnostic = { kind, ...diagnostic }
  }
}

/**
 * Returns safe Chinese UI text without exposing an unknown English exception.
 * @param error - Unknown failure received from a request or local operation.
 * @param fallback - Chinese text used when the failure is not recognized.
 * @returns Chinese text suitable for a user-facing error surface.
 */
export function mobileErrorMessage(error: unknown, fallback = message('errors.requestFailed')): string {
  if (error instanceof MobileApiError) return error.userMessage
  if (error instanceof Error && containsChinese(error.message)) return error.message
  return fallback
}

/** Builds the device-bound bearer value required by every authenticated Mobile Gateway route. */
export function mobileAuthorization(connection: Pick<MobileConnection, 'deviceId' | 'accessToken'>): string {
  return `Bearer ${connection.deviceId}.${connection.accessToken}`
}

/**
 * Whether a host is only reachable on this network: loopback, a private or
 * link-local address, or carrier-grade NAT (Tailscale and similar).
 *
 * Plain http is accepted only for these. A public address must be https, because
 * the pairing secret, the password and every bearer token travel over it.
 *
 * @param hostname - `URL.hostname`, with or without IPv6 brackets.
 * @returns True for a host that is not on the public internet.
 */
export function isLocalNetworkHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (host === 'localhost' || host.endsWith('.localhost')) return true
  if (host === '::1' || host.startsWith('fe80:') || /^f[cd][0-9a-f]{0,2}:/.test(host)) return true
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (v4 === null) return false
  const a = Number(v4[1])
  const b = Number(v4[2])
  if ([a, b, Number(v4[3]), Number(v4[4])].some((octet) => octet > 255)) return false
  return (
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    (a === 100 && b >= 64 && b <= 127)
  )
}

/**
 * Validates a gateway address before any secret is sent to it.
 *
 * Keeps a path prefix (a gateway may live under one) but drops credentials, the
 * query and the fragment, which would otherwise corrupt every `${gatewayUrl}/v1/…`.
 *
 * @param raw - Address from the QR payload or the login form.
 * @param invalidText - Chinese text for an address that does not parse.
 * @returns The normalized base URL without a trailing slash.
 * @throws {MobileApiError} When the address is invalid or is public plain http.
 */
export function normalizeGatewayUrl(raw: string, invalidText: string): string {
  let parsed: URL
  try {
    parsed = new URL(raw.trim())
  } catch (error) {
    throw createError('protocol', invalidText, { rawMessage: rawMessage(error) }, false)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')
    throw createError('protocol', invalidText, { rawMessage: `unsupported protocol ${parsed.protocol}` }, false)
  if (parsed.protocol === 'http:' && !isLocalNetworkHost(parsed.hostname))
    throw createError('protocol', message('errors.addressInsecure'), { rawMessage: 'public plain http' }, false)
  parsed.username = ''
  parsed.password = ''
  parsed.search = ''
  parsed.hash = ''
  return parsed.toString().replace(/\/$/, '')
}

/** How far the phone's clock may trail or lead the desktop before a QR code is refused locally. */
const PAIRING_CLOCK_SKEW_MS = 10 * 60 * 1_000

/** Exchanges a desktop-issued short-lived QR payload for one durable mobile device credential. */
export async function redeemMobilePairing(
  payload: MobilePairingQrPayload,
  options: RequestOptions = {},
): Promise<MobileConnection> {
  const gatewayUrl = normalizeGatewayUrl(payload.gatewayUrl, message('errors.qrGatewayInvalid'))
  const expiresAt = Date.parse(payload.expiresAt)
  // The desktop decides whether a code is still valid. The phone's clock may be off by
  // minutes, so it rejects locally only a code that is clearly stale on any clock.
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now() - PAIRING_CLOCK_SKEW_MS)
    throw createError('pairing-invalid', message('errors.pairingExpired'), {}, false)
  let result: Awaited<ReturnType<typeof requestJson>>
  try {
    result = await requestJson(
      `${gatewayUrl}/v1/pairing/redeem`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pairingId: payload.pairingId, pairingSecret: payload.pairingSecret }),
      },
      options,
    )
  } catch (error) {
    if (error instanceof RequestCancelledError) throw error
    if (error instanceof RequestTimeoutError) throw createError('timeout', message('errors.requestTimeout'), {}, false)
    throw createError('network', message('errors.pairingUnreachable'), {}, false)
  }
  const { response, decoded, decodeError } = result
  if (decodeError !== undefined && response.ok)
    throw createError('protocol', message('errors.pairingResponseInvalid'), { status: response.status }, false)
  if (!response.ok) {
    const fault = readGatewayFault(decoded)
    const code = fault?.code
    const kind = errorKind(code, response.status)
    throw createError(kind, userMessage(kind, code, response.status, fault?.message), {
      code,
      status: response.status,
      rawMessage: fault?.message,
    })
  }
  if (!isGatewayEnvelope<MobilePairingCredential>(decoded) || !isPairingCredential(decoded.data))
    throw createError('protocol', message('errors.pairingResponseInvalid'), { status: response.status })
  return { gatewayUrl, deviceId: decoded.data.deviceId, accessToken: decoded.data.accessToken }
}

/**
 * One desktop-published address plus the password that address accepts.
 *
 * Typed entry is the primary way in: the desktop shows a public address and a
 * password, and the user types both. It needs no camera and survives a desktop
 * restart that rotates the address.
 */
export interface MobilePasswordLogin {
  /** Public base URL the desktop published, without a trailing slash. */
  gatewayUrl: string
  /** Password the desktop is currently accepting. */
  password: string
}

/**
 * Exchanges a typed address and password for one durable mobile device credential.
 *
 * The gateway answers with the same `{ deviceId, accessToken }` envelope a
 * redeemed pairing returns, so the stored connection is identical either way.
 *
 * @param login - Desktop address and password as typed by the user.
 * @returns The stored connection shape, including the normalized gateway URL.
 */
export async function authenticateMobilePassword(
  login: MobilePasswordLogin,
  options: RequestOptions = {},
): Promise<MobileConnection> {
  const gatewayUrl = normalizeGatewayUrl(login.gatewayUrl, message('errors.addressInvalid'))
  const password = login.password.trim()
  if (password === '') throw createError('credentials', message('errors.passwordRequired'), {}, false)
  let result: Awaited<ReturnType<typeof requestJson>>
  try {
    result = await requestJson(
      `${gatewayUrl}/v1/auth`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password }),
      },
      options,
    )
  } catch (error) {
    if (error instanceof RequestCancelledError) throw error
    if (error instanceof RequestTimeoutError) throw createError('timeout', message('errors.requestTimeout'), {}, false)
    throw createError(
      'network',
      message(gatewayUrl.startsWith('http:') ? 'errors.addressBlockedCleartext' : 'errors.addressUnreachable'),
      {},
      false,
    )
  }
  const { response, decoded, decodeError } = result
  if (decodeError !== undefined && response.ok)
    throw createError('protocol', message('errors.loginResponseInvalid'), { status: response.status }, false)
  if (!response.ok) {
    const fault = readGatewayFault(decoded)
    const code = fault?.code
    const kind = errorKind(code, response.status)
    // Never report this failure: a gateway that echoes the rejected password in
    // its fault message would otherwise write that password to the device log.
    throw createError(
      kind,
      userMessage(kind, code, response.status, fault?.message),
      { code, status: response.status, rawMessage: fault?.code === undefined ? undefined : fault.message },
      false,
    )
  }
  if (!isGatewayEnvelope<MobilePairingCredential>(decoded) || !isPairingCredential(decoded.data))
    throw createError('protocol', message('errors.loginResponseInvalid'), { status: response.status }, false)
  return { gatewayUrl, deviceId: decoded.data.deviceId, accessToken: decoded.data.accessToken }
}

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

  async #post<T>(path: string, body: object): Promise<T> {
    let result: Awaited<ReturnType<typeof requestJson>>
    try {
      result = await requestJson(
        `${this.#connection.gatewayUrl}${path}`,
        {
          method: 'POST',
          headers: {
            authorization: mobileAuthorization(this.#connection),
            'content-type': 'application/json',
          },
          body: JSON.stringify(body),
        },
        this.#options,
      )
    } catch (error) {
      if (error instanceof RequestCancelledError) throw error
      if (error instanceof RequestTimeoutError)
        throw createError('timeout', message('errors.requestTimeout'), {}, false)
      throw createError('network', message('errors.network'), { rawMessage: rawMessage(error) })
    }
    const { response, decoded, decodeError } = result
    if (decodeError !== undefined && response.ok)
      throw createError('protocol', message('errors.responseInvalid'), { status: response.status })
    if (!response.ok) throw this.#httpError(response.status, decoded)
    if (!isGatewayEnvelope<T>(decoded))
      throw createError('protocol', message('errors.responseInvalid'), { status: response.status })
    return decoded.data
  }

  #httpError(status: number, decoded: unknown): MobileApiError {
    const fault = readGatewayFault(decoded)
    const code = fault?.code
    const raw = fault?.message
    const kind = errorKind(code, status)
    return createError(kind, userMessage(kind, code, status, raw), { code, status, rawMessage: raw })
  }
}

function isPairingCredential(value: unknown): value is MobilePairingCredential {
  return (
    isRecord(value) &&
    typeof value.deviceId === 'string' &&
    value.deviceId !== '' &&
    typeof value.accessToken === 'string' &&
    value.accessToken !== ''
  )
}

function isGatewayEnvelope<T>(value: unknown): value is GatewayEnvelope<T> {
  if (!isRecord(value) || value.contractVersion !== 1) return false
  return 'data' in value
}

function readGatewayFault(value: unknown): MobileGatewayFault['error'] | undefined {
  if (!isRecord(value) || !isRecord(value.error)) return undefined
  const code = typeof value.error.code === 'string' ? value.error.code : undefined
  const message = typeof value.error.message === 'string' ? value.error.message : undefined
  return code !== undefined && message !== undefined ? { code, message } : undefined
}

/**
 * Gateway codes that mean this phone's credential (or the typed password) was refused.
 *
 * Only these, on a 401, count as `credentials`: that kind makes the app delete its
 * pairing. A 403 from Cloudflare or another proxy, or a 401 without a gateway
 * envelope, says nothing about the device token and must not sign the phone out.
 */
const CREDENTIAL_FAULT_CODES = new Set(['unauthorized', 'device-unauthorized', 'credentials'])

function errorKind(code: string | undefined, status: number): MobileApiErrorKind {
  const normalized = code?.toLowerCase()
  if (status === 401 && normalized !== undefined && CREDENTIAL_FAULT_CODES.has(normalized)) return 'credentials'
  if (normalized === 'pairing-not-found') return 'pairing-invalid'
  if (normalized === 'session-not-found' || normalized === 'not-found') return 'session-not-found'
  if (normalized === 'model-unavailable') return 'model-unavailable'
  if (normalized === 'agent-preset-locked') return 'agent-preset-locked'
  if (normalized === 'agent-preset-not-found') return 'agent-preset-not-found'
  if (normalized === 'agent-preset-invalid') return 'agent-preset-invalid'
  if (normalized === 'settings-rejected') return 'settings-rejected'
  if (normalized === 'settings-conflict') return 'settings-conflict'
  if (status === 404) return 'session-not-found'
  // The desktop answered and refused: not an outage, so it is not retried as one.
  if (normalized === 'upstream-rejected') return 'http'
  if (normalized === 'upstream-unavailable' || status === 502 || status === 503 || status === 504)
    return 'desktop-unavailable'
  if (normalized === 'bad-request' || (status >= 400 && status < 500)) return 'http'
  return status >= 400 ? 'http' : 'unknown'
}

function userMessage(
  kind: MobileApiErrorKind,
  code: string | undefined,
  status: number,
  raw: string | undefined,
): string {
  if (raw !== undefined && containsChinese(raw)) return raw
  if (kind === 'credentials') return message('errors.credentials')
  if (kind === 'pairing-invalid') return message('errors.pairingInvalid')
  if (kind === 'session-not-found') return message('errors.notFound')
  if (kind === 'model-unavailable') return message('errors.modelUnavailable')
  if (kind === 'agent-preset-locked') return message('errors.agentModeLocked')
  if (kind === 'agent-preset-not-found') return message('errors.agentPresetNotFound')
  if (kind === 'agent-preset-invalid') return message('errors.agentPresetLocked')
  if (kind === 'settings-rejected') return message('errors.settingsRejected')
  if (kind === 'settings-conflict') return message('errors.settingsConflict')
  if (kind === 'desktop-unavailable') return message('errors.desktopUnavailable')
  if (code === 'bad-request') return message('errors.requestInvalid')
  return format('errors.httpFailed', { status })
}

function createError(
  kind: MobileApiErrorKind,
  message: string,
  diagnostic: Omit<MobileApiDiagnostic, 'kind'> = {},
  report = true,
): MobileApiError {
  const error = new MobileApiError(kind, message, diagnostic)
  if (report) console.warn('[mobile-api]', error.diagnostic)
  return error
}

function rawMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function containsChinese(value: string): boolean {
  return /[\u3400-\u9fff]/u.test(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Client metadata the account reads require; the gateway validates it again. */
function accountClientMetadata(): { version: string; locale: string; timezoneOffsetSeconds: number } {
  return {
    locale: Intl.DateTimeFormat().resolvedOptions().locale,
    // `getTimezoneOffset` counts minutes west of UTC; the Host expects the same sign.
    timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
    version: appConfig.expo.version,
  }
}

function isAccountWallet(value: unknown): value is MobileAccountWallet {
  return (
    isRecord(value) &&
    (value.currency === 'CNY' || value.currency === 'USD') &&
    typeof value.balance === 'string' &&
    value.balance.trim() !== ''
  )
}

function isAccountProfile(value: unknown): value is {
  avatarUrl?: string | null
  contact: string | null
  name: string | null
} {
  return (
    isRecord(value) &&
    (value.name === null || typeof value.name === 'string') &&
    (value.contact === null || typeof value.contact === 'string') &&
    (value.avatarUrl === undefined || value.avatarUrl === null || typeof value.avatarUrl === 'string')
  )
}

/** One slash command the Host advertises; only `name` is required to send it. */
function isSkillDescriptor(value: unknown): value is MobileSkillDescriptor {
  return (
    isRecord(value) &&
    typeof value.name === 'string' &&
    value.name.trim() !== '' &&
    value.name.startsWith('/') === false &&
    typeof value.description === 'string' &&
    typeof value.modelInvocable === 'boolean'
  )
}

function isReferenceFile(value: unknown): value is MobileReferenceFileCandidate {
  return (
    isRecord(value) &&
    typeof value.path === 'string' &&
    value.path !== '' &&
    (value.kind === 'file' || value.kind === 'directory')
  )
}

function isReferenceSession(value: unknown): value is MobileReferenceSessionCandidate {
  return (
    isRecord(value) &&
    typeof value.sessionId === 'string' &&
    value.sessionId !== '' &&
    typeof value.label === 'string' &&
    typeof value.mention === 'string' &&
    value.mention !== '' &&
    typeof value.sameWorkspace === 'boolean' &&
    typeof value.createdAt === 'number'
  )
}

function isCommandDescriptor(value: unknown): value is MobileCommandDescriptor {
  return (
    isRecord(value) &&
    typeof value.name === 'string' &&
    value.name.trim() !== '' &&
    value.name.startsWith('/') === false &&
    typeof value.description === 'string'
  )
}

function isScheduleDeliveryReceipt(value: unknown): value is MobileScheduleDeliveryReceipt {
  return (
    isRecord(value) &&
    typeof value.scheduledAt === 'string' &&
    typeof value.deliveredAt === 'string' &&
    typeof value.messageId === 'string' &&
    value.messageId.trim() !== '' &&
    typeof value.targetSessionId === 'string' &&
    value.targetSessionId.trim() !== ''
  )
}

function isScheduleDeliveryRecord(value: unknown): value is MobileScheduleDeliveryRecord {
  return (
    isScheduleDeliveryReceipt(value) &&
    isRecord(value) &&
    (value.prompt === undefined || typeof value.prompt === 'string')
  )
}

function isScheduleHistoryPage(value: unknown): value is MobileScheduleHistoryPage {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    value.id.trim() !== '' &&
    Array.isArray(value.records) &&
    value.records.every(isScheduleDeliveryRecord) &&
    typeof value.earlierRecordsUnavailable === 'boolean' &&
    typeof value.earlierRecordsPruned === 'boolean' &&
    isRecord(value.retention) &&
    typeof value.retention.days === 'number' &&
    typeof value.retention.records === 'number' &&
    (value.nextBefore === undefined || typeof value.nextBefore === 'string')
  )
}

function isScheduleEntry(value: unknown): value is MobileScheduleEntry {
  if (!isRecord(value) || !isRecord(value.target)) return false
  return (
    typeof value.id === 'string' &&
    value.id.trim() !== '' &&
    (value.kind === undefined ||
      value.kind === 'after' ||
      value.kind === 'at' ||
      value.kind === 'every' ||
      value.kind === 'daily' ||
      value.kind === 'weekly' ||
      value.kind === 'cron' ||
      value.kind === 'rrule') &&
    typeof value.title === 'string' &&
    typeof value.prompt === 'string' &&
    typeof value.scheduledAt === 'string' &&
    (value.createdAt === undefined || typeof value.createdAt === 'string') &&
    (value.updatedAt === undefined || typeof value.updatedAt === 'string') &&
    (value.time === undefined || typeof value.time === 'string') &&
    (value.timeZone === undefined || typeof value.timeZone === 'string') &&
    (value.weekdays === undefined ||
      (Array.isArray(value.weekdays) && value.weekdays.every((day) => typeof day === 'number'))) &&
    (value.everySeconds === undefined || typeof value.everySeconds === 'number') &&
    (value.afterSeconds === undefined || typeof value.afterSeconds === 'number') &&
    (value.expression === undefined || typeof value.expression === 'string') &&
    (value.rrule === undefined || typeof value.rrule === 'string') &&
    (value.executionActive === undefined || typeof value.executionActive === 'boolean') &&
    (value.deliveryFloorEndsAt === undefined || typeof value.deliveryFloorEndsAt === 'string') &&
    (value.lastDelivery === undefined || isScheduleDeliveryReceipt(value.lastDelivery)) &&
    (value.status === 'active' || value.status === 'paused' || value.status === 'ended') &&
    (value.target.kind === 'new' ||
      ((value.target.kind === 'session' || value.target.kind === 'new_once') &&
        typeof value.target.sessionId === 'string' &&
        value.target.sessionId.trim() !== ''))
  )
}
