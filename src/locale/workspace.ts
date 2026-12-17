/**
 * Copy for the workspace hero: the selected-session summary, the composer's
 * guard messages, and the status line under the header.
 */

/** Workspace screen copy. */
export const workspace = {
  /** Empty catalogue: the phone can start a session, so say so instead of leaving a dead composer. */
  noSessions: '还没有会话',
  noSessionsDetail: '新建一个会话，或从抽屉里打开桌面端已有的对话。',
  newSession: '新建会话',
  newSessionFailedTitle: '无法新建会话',
  sectionTitle: '工作区',
  /** The empty new-session hero, matching the desktop's own headline. */
  heroTitle: '探索未至之境',
  /** Badge beside the hero headline; the desktop shows it on preview builds. */
  heroPreview: '预览版',
  pickSession: '选择会话',
  pickSessionFirst: '请先选择一个会话后再发送。',
  /** `{title}` is the selected session's display title. */
  currentSessionNamed: '当前会话：{title}',

  /** `{label}` is the mode name a new session will start with. */
  presetModeTrigger: '设置新会话默认模式：{label}',
  /** `{label}` is the current agent mode's name. */
  selectMode: '选择智能体模式：{label}',

  connectFirst: '请先连接桌面端。',
  pickDesktopSession: '请先选择一个桌面会话。',
  /** `{reason}` is the failure the API client reported. */
  loadFailed: '桌面工作区加载失败：{reason}',
  attentionSectionTitle: '待处理与运行中',
  recentSectionTitle: '最近活跃会话',
  recentOpenSession: '继续会话：{title}',
  recentRunningBadge: '运行中',
  recentPendingBadge: '{count} 待审批',
} as const
