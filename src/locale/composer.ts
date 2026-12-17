/**
 * Copy for the message composer: the editor placeholder, attachment pickers and
 * their permission failures, the send and stop actions, and the permission,
 * mode, and model triggers.
 */

/** Composer copy. */
export const composer = {
  switching: '正在切换会话配置…',
  // `ui-conversation` `placeholder.default`, printed by the in-session composer.
  placeholder: '发消息或创建任务…',
  // `placeholder.hero`, printed by the workspace hero whose empty state still
  // describes what to build.
  heroPlaceholder: '描述你想要构建的内容…',
  inputLabel: '消息输入',

  // The Web's add control carries `input.commands` and opens one menu of files
  // and slash commands (`ui-commands`).
  addContent: '添加图片或选择操作',
  menuAddSection: '添加',
  menuFile: '文件',
  menuFileDetail: '图片附件，最长边缩放到 1600 像素后上传',
  menuCommandSection: '指令',
  menuSkillSection: '技能',
  menuSlashSection: '指令与技能',
  skillUserOnly: '仅用户可调用',
  menuMention: '引用',
  menuMentionDetail: '插入 @ 引用工作区文件或其他会话',
  menuGoal: '目标',
  menuGoalDetail: '设置或查看长期任务目标',
  menuPermission: '权限',
  menuPermissionDetail: '切换权限预设（沙箱模式与审批策略）',
  menuMode: '模式',
  menuModeDetail: '切换智能体模式',
  menuModel: '模型',
  menuModelDetail: '选择本会话使用的模型',
  addImage: '添加图片',
  addImageDetail: '图片会在本机缩到最长边 1600 像素再上传。',
  takePhoto: '拍照',
  choosePhoto: '从照片库选择',
  /** `{count}` draft images currently attached; `{size}` is their encoded total. */
  imagesAdded: '已添加 {count} 张图片，共 {size}',
  /** `{count}` images one message may carry. */
  imageTooMany: '一条消息最多添加 {count} 张图片。',
  /** `{skipped}` picks beyond the cap, which is `{count}`. */
  imageTooManyPartial: '一条消息最多添加 {count} 张图片，已忽略 {skipped} 张。',
  imageSkippedTitle: '部分图片未添加',
  /** `{count}` skipped images and the `{limit}` the draft may carry in total. */
  imageSkippedBody: '有 {count} 张图片超出单条消息的附件上限（共 {limit}），已跳过。可以少选几张再发。',
  /** `{index}` is 1-based, matching the remove button's label. */
  attachmentImage: '附件图片 {index}',
  removeAttachment: '移除附件图片 {index}',
  imageAddFailedTitle: '无法添加图片',
  imageAddFailedBody: '所选图片未提供可上传的数据，请重新选择。',
  photoLibraryFailedTitle: '无法打开照片库',
  photoLibraryFailedBody: '请检查照片权限后重试。',
  cameraPermissionTitle: '需要相机权限',
  cameraPermissionBody: '请允许 DeepSeek Harness 使用相机后再拍照。',
  cameraFailedTitle: '无法打开相机',
  cameraFailedBody: '请检查相机权限后重试。',

  send: '发送消息',
  /** Primary control while the agent runs and a draft is waiting. */
  sendQueue: '排队发送',
  sendSteer: '插话发送',
  sending: '正在发送消息',
  /** Stands in for the placeholder while the stream is down and nothing is drafted. */
  offlinePlaceholder: '连接已断开，恢复后可发送',
  /** Names the disabled send control while the stream is down. */
  offlineSendLabel: '连接已断开，无法发送',
  stop: '停止当前任务',
  stopping: '正在停止当前任务',
  continueGenerating: '继续生成',
  continuingGenerating: '正在继续生成',

  /** `{label}` is the current model's name. */
  selectModel: '选择模型：{label}',
  modelNeedsSession: '模型需先选择会话',
  modelLocked: '模型由桌面端控制',
  menuPasteImage: '粘贴剪贴板图片',
  menuPasteImageDetail: '从系统剪贴板直接导入截图或复制的图片',
  clipboardNoImage: '剪贴板中没有可粘贴的图片',
  menuWorkspaceFile: '浏览工作区文件',
  menuWorkspaceFileDetail: '搜索并插入桌面端工作区文件引用',
  workspacePickerTitle: '选择工作区文件',
  workspacePickerSearch: '搜索文件名或相对路径…',
  workspacePickerEmpty: '未找到匹配的工作区文件',
  sendRetainedNotice: '发送失败，草稿与附件已保留，可直接重试',
  pasteClipboardImageChip: '粘贴截图',
  pasteClipboardCodeChip: '粘贴为代码块',
  clipboardEmptyToast: '剪贴板中没有文本内容',
  quickPromptContinue: '继续',
  quickPromptContinueText: '请继续完成剩余步骤。',
  quickPromptRunTests: '跑测试并修复',
  quickPromptRunTestsText: '请运行相关测试并修复所有报错。',
  quickPromptCheckDiff: '检查改动',
  quickPromptCheckDiffText: '请检查当前 git status 与 diff，确认没有遗漏或副作用。',
  quickPromptSummarize: '总结改动',
  quickPromptSummarizeText: '请简要总结刚才完成的修改与验证结果。',
  quickPromptPlanOnly: '先给方案',
  quickPromptPlanOnlyText: '请先分析原因并给出修改方案，暂不修改代码。',
  quickPromptAdd: '保存常用语',
  quickPromptAddTitle: '添加快捷短语',
  quickPromptLabelInput: '标签名称（如：代码审查）',
  quickPromptBodyInput: '点击后填入的完整提示词内容…',
  quickPromptSave: '保存',
  quickPromptDeletedToast: '已移除快捷短语',
  previewAttachmentTitle: '图片预览（{current}/{total}）',
  previewAttachmentZoomHint: '双指捏合可放大检查细节',
  previewAttachmentRemove: '移除此图片',
} as const
