/**
 * Copy for the session drawer: the new-session action, workspace groups, the
 * search panel, per-row menus, and the failure alerts those actions raise.
 */

/** Session drawer copy. */
export const drawer = {
  plugins: '插件',
  automations: '自动化任务',
  restore: '恢复会话',
  restoreFailed: '恢复会话失败',
  newSession: '新会话',
  connectFirst: '请先连接桌面端',
  /** The sentence form, used where the copy is not a control label. */
  connectFirstBody: '请先连接桌面端。',

  workspaces: '工作区',
  sessions: '会话',
  groupByWorkspace: '按工作区',
  groupByWorkspaceTree: '按工作区树',
  manualOrder: '手动排序',
  filterSessions: '筛选会话',
  hideArchived: '隐藏已归档',
  showArchived: '全部对话（显示已归档）',
  onlyArchived: '仅显示已归档',
  archived: '已归档',
  archivedNotOpenable: '该会话已归档，请先恢复后再打开。',
  moveUp: '上移',
  moveDown: '下移',
  singleList: '单列表',

  sessionsLoadFailed: '会话加载失败，请稍后重试。',
  searching: '正在搜索会话历史…',
  searchFailed: '搜索会话内容失败，请稍后重试。',
  noSearchResults: '无匹配会话',
  searchTooManyResults: '结果较多，请使用更具体的关键词。',
  noSessions: '暂无会话。',

  collapseSession: '收起会话',
  collapse: '收起',
  expand: '展开',

  pinSession: '置顶会话',
  unpinSession: '取消置顶',
  pinned: '已置顶',
  unpinned: '已取消置顶',
  pinFailed: '置顶失败',
  unpinFailed: '取消置顶失败',
  copySessionId: '复制 Session ID',
  sessionIdCopied: 'Session ID 已复制',
  /** `{count}` running sub-agents under one session row. */
  subagentsRunning: '{count} 个子智能体运行中',
  archiveActivityTurn: '进行中的回合',
  /** `{count}` background jobs that archiving would stop. */
  archiveActivityJobs: '{count} 个后台任务',
  /** `{count}` running sub-agents that archiving would stop. */
  archiveActivitySubagents: '{count} 个运行中的子智能体',
  archiveStopTitle: '停止并归档此会话？',
  archiveStopBody:
    '这个会话还有正在进行的工作。归档会先停止它们；之后可以在「全部对话」里恢复会话，但被停止的工作不会自动继续。',
  archiveStopAction: '停止并归档',
  archiveSession: '归档会话',
  archive: '归档',
  /** Transient confirmation after an archive, printed with an undo. */
  archiveDone: '已归档',
  removeWorkspace: '移除工作区',
  remove: '移除',

  newSessionFailedTitle: '新建会话失败',
  forkFailedTitle: '分叉会话失败',
  archiveFailedTitle: '归档会话失败',
  removeWorkspaceFailedTitle: '移除工作区失败',

  removeWorkspaceBody: '“{title}”将不再显示为分组；桌面文件夹和所有会话记录不会被删除。',
  removeWorkspaceDetail: '保留桌面文件夹和会话记录',
  archiveSessionBody: '“{title}”将从桌面和手机的活动会话列表中移除。',

  close: '关闭会话列表',
  searchSessions: '搜索会话',
  searchPlaceholder: '搜索会话名称',
  clearSearch: '清除搜索',
  viewSettings: '会话视图设置',
  groupBy: '分组方式',
  sortBy: '排序方式',
  recentlyUpdated: '最近更新',
  workspaceActions: '工作区操作',
  sessionActionsIdentity: '会话',
  sessionActionsOutput: '产物',
  sessionActionsArchive: '归档',
  /** `{title}` names the session whose action menu opens. */
  sessionActionsFor: '{title} 的操作',
  renameWorkspace: '重命名工作区',
  rename: '重命名',
  forkSession: '分叉会话',
  syncSessions: '同步会话状态',
  expandMore: '展开其余 {count} 个会话',
  openSession: '打开会话 {title}',
  unread: '未读',
  markUnread: '标记为未读',
  markRead: '标记为已读',
  markReadStateFailed: '更新已读状态失败',
  newSessionInWorkspace: '在此工作区新建会话',
  addWorkspace: '添加工作区',
  addWorkspaceTitle: '添加桌面工作区',
  addWorkspaceBody: '输入桌面端已存在的目录绝对路径，添加为工作区分组。',
  addWorkspacePlaceholder: '例如 /Users/name/project',
  addWorkspaceConfirm: '添加',
  addWorkspaceEmpty: '请输入桌面目录路径。',
  addWorkspaceFailed: '添加工作区失败',
  moveWorkspaceUp: '上移工作区',
  moveWorkspaceDown: '下移工作区',
  reorderFailed: '更新顺序失败',
  switchDesktopHost: '切换桌面主机',
} as const
