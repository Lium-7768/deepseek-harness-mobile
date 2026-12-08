/**
 * Copy for the settings screen: section titles, the model and permission
 * summaries, plugin groups, and the connection panel.
 *
 * The screen edits only what the desktop marks writable, so several strings
 * explain why a control is disabled rather than naming the control itself.
 */

/** Settings screen copy. */
export const settings = {
  fieldAccessibilityLabel: '{label}：{value}',
  title: '设置',

  /** Desktop order -10, ahead of every other section. */
  sectionAccount: '账号与余额',
  sectionGeneral: '通用设置',
  sectionConnection: '桌面端连接',
  sectionModels: '模型',
  sectionPlugins: '内置插件',
  sectionPresets: 'Agent 预设',

  savedTitle: '设置已保存',
  saveFailedTitle: '设置保存失败',
  saveFailedBody: '无法保存设置，请稍后重试。',
  loadFailed: '设置加载失败，请稍后重试。',
  mobileScopeNote: '移动端只修改桌面端明确允许的设置；敏感配置仍由桌面端管理。',
  readOnlyProvider: '桌面端设置提供方为只读，修改控件已禁用。',

  currentVersion: '当前版本：{version}',

  builtinMode: '内置模式',
  customMode: '自定义模式',
  modeStandardDetail: '处理代码、文件和资料，适合大多数任务。Agent 会按需使用检索、编辑和终端等工具。',
  modePtcDetail: '包含标准模式的所有能力，更适合批量调用工具，并对结果进行筛选、整理、去重、统计或汇总的任务。',
  modeMinimalDetail: 'Agent 使用终端和图片读取工具，并支持上下文压缩，适合测试和对比其基础表现。',
  modeCreativeDetail: '用对话定制 DSH：让 Agent 编写插件，添加新功能或界面；也能组合工具和提示词，创建自己的模式。',
  modeAppliesToNewSessions: '之后创建的会话将使用此模式。',
  noPresetsConfigured: '桌面端未配置智能体预设。',
  noPresets: '桌面端没有可用的智能体预设。',
  customPresetsUnsupported: '当前部署不支持在移动端创建自定义预设。',
  presetsLoadFailed: '智能体预设加载失败，请稍后重试。',
  presetReadOnly: '只读查看预设内容。',
  presetEmpty: '预设内容为空。',
  /** `{name}` is the preset's display name or id. */
  viewPreset: '查看 {name}',
  /** Pill on the preset a new session starts with. */
  defaultTag: '新任务默认',
  /** Pill on a preset the product ships rather than the user authoring. */
  shippedTag: '内置',

  permissionWorkspace: '新会话默认使用工作区写入权限。',
  permissionFull: '新会话默认使用完全访问权限。',

  defaultModel: '新会话默认模型',
  defaultReasoningEffort: '新会话默认推理强度',
  defaultReasoningEffortNote: '当前默认模型支持思考强度调节时，新创建的会话默认采用此档位。',
  modelSavedTitle: '默认模型已保存',
  modelSaveFailedTitle: '默认模型保存失败',
  modelSaveFailedBody: '无法保存默认模型，请稍后重试。',
  modelAppliesToNewSessions: '之后创建的会话将使用此模型。',
  modelScopeNote: '仅影响之后创建的会话。会话中的模型可在输入框底部单独切换。',
  modelsLoadFailed: '模型目录加载失败，请稍后重试。',
  defaultModelLoadFailed: '默认模型加载失败，请稍后重试。',
  noModels: '当前没有可用模型。',
  modelManagedByDesktop: '默认模型由桌面端配置提供方管理，当前不可在移动端修改。',

  effectRestart: '重启生效',
  effectLive: '实时生效',
  noPlugins: '桌面端没有可展示的插件配置。',

  groupDeepseekModels: 'DeepSeek 模型',
  groupPiAiModels: 'Pi AI 模型',
  groupDeepseekSearch: 'DeepSeek 网页搜索',
  groupTerminal: '终端',
  groupAgentLoop: '智能体循环',

  connectionSection: '桌面端连接',
  connected: '已连接',
  disconnected: '未连接',
  gateway: '移动网关',
  deviceId: '设备 ID',
  /** `{deviceId}` is the paired device's identifier. */
  deviceIdValue: '设备 ID：{deviceId}',
  deviceIdNone: '设备 ID：未连接',
  forgetTitle: '忘记此桌面端？',
  forgetBody: '这只会移除手机上的凭据。如需阻止后续访问，请在桌面端撤销设备。',
  forget: '忘记',
  forgetFailedTitle: '忘记连接失败',
  forgetFailedBody: '无法移除本机凭据，请稍后重试。',

  fullAccessTitle: '启用完全访问？',
  fullAccessBody: '这会让之后创建的会话不受工作区范围限制地访问文件。',

  /** Loading placeholders, one per panel. */
  loading: '正在加载设置…',
  loadingModels: '正在加载模型目录…',
  loadingPlugins: '正在读取插件配置…',
  loadingPresets: '正在加载智能体预设…',
  loadingPresetBody: '正在读取预设…',

  /** Section entry copy on the settings index. */

  modeSectionTitle: '新会话默认智能体模式',
  modeSectionDescription: '仅影响之后创建的会话。运行中的会话不会改变。',
  permissionSectionTitle: '默认权限',
  permissionSectionDescription: '仅影响之后创建的会话；当前会话的权限请求仍需逐项审批。',
  permissionReadOnlyLabel: '只读',
  permissionWorkspaceLabel: '工作区写入',
  permissionFullLabel: '完全访问',

  appearance: '外观',
  appearanceDetail: '选择手机端的显示外观，或跟随系统设置。',
  appearanceSaved: '外观已更新。',
  appearanceLight: '浅色',
  appearanceDark: '深色',
  appearanceSystem: '跟随系统',
  language: '语言',
  languageValue: '中文',
  languageDetail: '移动端当前提供中文界面；桌面端语言设置不会改变移动端文案。',
  enterBehavior: '忙碌时的发送行为',
  enterBehaviorQueue: '排队发送',
  enterBehaviorSteer: '插话发送',
  enterBehaviorDetail: '智能体运行时发送消息的方式：排队等当前回合结束，或插话打断当前回合。',
  enterBehaviorSaved: '发送行为已更新',
  transcriptView: '工作步骤展示',
  transcriptViewDetail: '选择希望看到多少工具调用细节',
  transcriptViewCompact: '简洁',
  transcriptViewStandard: '标准',
  transcriptViewDetailed: '详细',
  transcriptViewVerbose: '完全展开',
  transcriptViewSaved: '工作步骤展示已更新。',
  collapseTiming: '工作步骤收起时机',
  collapseTimingDetail: '选择何时自动收起工作步骤',
  collapseTimingCompletion: '回答结束后',
  collapseTimingNextInput: '下次有新消息时',
  collapseTimingSaved: '工作步骤收起时机已更新。',
  foldedReplies: '收起后显示的回复',
  foldedRepliesDetail: '工作步骤收起后，保留哪些助手回复',
  foldedRepliesAll: '全部回复',
  foldedRepliesFinal: '仅最终回答',
  foldedRepliesSaved: '收起后显示的回复已更新。',
  performanceUsage: '性能与用量',
  performanceUsageDetail: '选择性能与用量信息展示的详细程度',
  performanceUsageCompact: '简洁',
  performanceUsageDetailed: '详细',
  performanceUsageSaved: '性能与用量展示已更新。',

  modelDirectoryUnavailable: '{name}：目录暂不可用。',
  desktopOnly: '桌面端专属',

  pluginsLoadFailed: '插件配置加载失败，请稍后重试。',
  pluginsReadOnlyNote: '移动端不安装、卸载或任意修改插件。下列配置命名空间仅用于确认桌面端已加载的能力。',
  searchPlugins: '搜索插件',
  clearPluginSearch: '清除搜索',
  noPluginMatches: '没有匹配的插件。',

  presetReadFailed: '预设读取失败，请稍后重试。',
  editPreset: '编辑此预设',
  editPresetDetail: '移动端不打开或修改本地预设文件。',
  // `sectionIntro` and `builtInGroup` from ui-agent-preset's locale: the Web's
  // Agent 预设 tab describes the presets themselves, then groups the shipped
  // ones under 内置.
  presetsIntro: '选择 Agent 的工具和工作方式。日常任务用「标准模式」，扩展 DSH 的能力用「创造模式」。',
  presetsBuiltInGroup: '内置',
  // The desktop's preset card footer and the opening paragraph of its 如何使用
  // guide; the mobile dialog shows that paragraph instead of the full guide.
  presetExplanation: '模式说明',
  presetHowToUse: '如何使用',
  presetGuideStandard: '新建任务时选择「标准模式」，说明要完成什么、相关文件在哪里，以及怎样判断任务完成。',
  presetGuidePtc: '新建任务时选择「PTC 模式」，说明输入文件、处理规则和输出格式。代码由 Agent 编写。',
  presetGuideMinimal: '新建任务时选择「极简模式」。做对照测试时，保持模型、权限、任务输入和工作区起始状态一致。',
  presetGuideCordis: '新建任务时选择「创造模式」，说明希望增加什么能力、从哪里使用，以及怎样验证效果。',

  forgetAction: '忘记此桌面端',
  backToSettings: '返回设置',
  close: '关闭设置',

  accountReadOnly: '只读：登录、退出与奖励领取请在桌面端操作。',
  accountSignedOut: '桌面端尚未登录 DeepSeek 账号。',
  accountName: '账号名称',
  accountNameMissing: '未提供',
  accountContact: '联系方式',
  accountContactMissing: '未提供',
  accountAvatar: '头像',
  accountSynced: '已同步',
  accountBalance: '余额',
  accountBalanceEmpty: '暂无余额记录',
  accountBonus: '赠送额度',

  notificationDetails: '通知内容',
  notificationDetailsDetail: '锁屏上任何人都能看到通知。隐藏后只显示「需要你回答」等状态，不显示会话名和具体内容。',
  notificationDetailsShown: '显示会话名和内容',
  notificationDetailsHidden: '只显示状态',

  toggleOn: '已开启',
  toggleOff: '已关闭',

  sessionLogTitle: '在使用官方模型 API 时上传 Session Log',
  sessionLogDetail: '帮助改进 DeepSeek 模型与产品',
  sessionLogSaved: 'Session Log 上传偏好已更新。',

  pluginConfigurableTag: '可配置',
  pluginBackToList: '返回内置插件',
  pluginOverriddenTag: '已覆盖',
  pluginResetDefault: '恢复默认',
  pluginDefaultPlaceholder: '使用默认值',
  pluginSave: '保存',
  pluginSaving: '保存中…',
  pluginSavedBody: '插件配置已同步至桌面端。',
  pluginInvalidNumber: '请填数字；留空表示使用默认值。',
  pluginInvalidNonNegativeInt: '请输入不小于 0 的整数；留空表示使用默认值。',
  pluginInvalidPositiveInt: '请输入不小于 1 的整数；留空表示使用默认值。',
  pluginInvalidCount: '请填 1–50 的整数；留空表示使用默认值。',

  agentLoopTitle: 'Agent 循环',
  agentLoopDescription: '控制 Agent 派发工具调用的方式。',
  agentLoopMaxParallel: '并行工具调用数',
  agentLoopMaxParallelHint: '同一步内最多同时运行多少个可并行的调用。',

  shellTitle: '终端',
  shellDescription: '限制每条命令最多能跑多久、最多输出多少内容。',
  shellTimeoutMs: '命令超时（毫秒）',
  shellTimeoutMsHint: '单条命令允许运行多久，超时即终止。',
  shellMaxOutputBytes: '单流输出上限（字节）',
  shellMaxOutputBytesHint: '超出部分会转存到临时文件，而不是被丢弃。',

  subagentTitle: '子智能体',
  subagentDescription: '设置子智能体的递归层级、数量和模型选择权限。',
  subagentMaxDepth: '最大递归深度',
  subagentMaxDepthHint: '限制 Agent 创建子智能体的递归层级（0 表示禁用子智能体）。',
  subagentMaxActive: '子智能体并行数量上限',
  subagentMaxActiveHint: '同一主 Agent 下同时存活的子智能体总数，主 Agent 不计入。',
  subagentModelSelectionToggle: '允许 Agent 为子智能体选择模型',
  subagentModelSelectionHint: '开启后，Agent 可从已授权模型中为每个子智能体选择模型；关闭后继承父 Agent 或默认模型。',

  webSearchTitle: '网页搜索与获取',
  webSearchDescription: '选择网页搜索与网页获取使用的提供方。',
  webSearchProvider: '网页搜索提供方',
  webFetchProvider: '网页获取提供方',
  webProviderAuto: '自动选择',
  webProviderDeepSeek: 'DeepSeek Search API',
  webProviderLegacy: 'DeepSeek 服务端搜索',
  webProviderLocal: '本机直接获取',
  webProviderDeepSeekFetch: 'DeepSeek Fetch API',
  webProviderMissing: '{id}（未加载）',
  webProvidersFailed: '无法读取提供方列表，此菜单可能不完整。',
  webSearchCount: '每次搜索结果数',
  webSearchCountHint: '每次搜索返回的结果条数，1–50，默认 10。',
  webLegacyMaxUses: '单次请求最多搜索次数',
  webLegacyMaxUsesHint: '每次 Messages 请求允许的服务端搜索次数上限，须为正整数，默认 5。',
} as const
