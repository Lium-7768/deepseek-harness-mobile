/**
 * Copy for rendered Markdown: the code block header, its copy action, and the
 * collapse control.
 */

/** Markdown copy. */
export const markdown = {
  /** Banner label on a `diff`/`patch` fence. */
  diff: 'diff',
  /** `{shown}` rows rendered before the fence is clipped. */
  diffTruncated: '已显示前 {shown} 行',
  openLinkFailed: '无法打开链接，请检查地址或稍后重试。',
  // `codeBlock.title` in the desktop dictionary: the banner names the block, not the language.
  code: '代码块',
  wrapCode: '自动换行',
  unwrapCode: '取消自动换行',
  copyCode: '复制代码',
  copied: '代码已复制',
  copyFailedTitle: '复制失败，请重试',
  copyFailed: '复制失败，请重试。',
  collapseBlock: '折叠代码块',
  expandBlock: '展开完整代码块',
  collapse: '收起',
  /** `{count}` lines hidden by the collapse. */
  expandAll: '展开全部 {count} 行',
  copyTable: '复制表格',
  tableCopied: '表格已复制',
  expandTable: '全屏查看表格',
  tableSheetTitle: '表格预览（{rows} 行 × {columns} 列）',
  tableScrollHint: '左右滑动查看完整列',
  openFilePreview: '预览文件 {path}',
  /** `{count}` lines the collapsed code block does not show. */
  hiddenLines: '… 还有 {count} 行',
  expandCodeFullscreen: '全屏查看代码',
  codeSheetLineNumbers: '切换行号',
  codeSheetCiteInChat: '引用到对话',
  codeSheetCitedToast: '已将代码插入对话草稿',
  tableFilterPlaceholder: '筛选表格行…',
  tableFilterEmpty: '无匹配表格行',
  tableCopyMarkdown: '复制 Markdown 表格',
  tableCiteInChat: '引用表格到对话',
  tableCitedToast: '已将表格插入对话草稿',
  expandDiffFullscreen: '全屏查看差异',
} as const
