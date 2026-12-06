/**
 * Event and presentation types shared by the conversation, export and stats code.
 *
 * Kept local so the mobile client has no workspace dependency on the desktop
 * repository. When the Gateway's event payloads change, update these types and
 * the code that reads them together.
 *
 * An earlier version also held a keyword-based "is this event visible" projection.
 * Nothing used it, and it hid any message that merely mentioned certain words
 * (for example `agents.md`), so it was removed rather than left for a later caller.
 */

/** User-facing category assigned to a projected session event. */
export type SharedMessageKind = 'user' | 'assistant' | 'tool' | 'system' | 'agent'
/** Compact execution state displayed for a projected tool event. */
export type ToolState = 'running' | 'completed' | 'failed'
/** A prose or fenced-code segment extracted from visible message text. */
export type MessageSegment = { kind: 'text' | 'code'; text: string; language?: string }
/** Client-neutral display record derived from one user-visible session event. */
export type SharedMessagePresentation = {
  kind: SharedMessageKind
  label: string
  text: string
  segments: MessageSegment[]
  toolState?: ToolState
  toolName?: string
  callId?: string
  toolInput?: string
  toolOutput?: string
  /**
   * The call's own metadata, as the Host recorded it.
   *
   * A file mutation reports the path it wrote, the operation, and its diff here, and a
   * web search reports its sources. Rows that name those facts read this rather than
   * re-parsing the result text.
   */
  toolMeta?: Readonly<Record<string, unknown>>
  sourceSeq?: number
}
/** Durable event together with its optional source sequence. */
export type SharedEventItem = { seq?: number; event: Record<string, unknown> }
