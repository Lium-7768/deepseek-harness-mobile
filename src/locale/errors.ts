/**
 * Failure copy the API client surfaces.
 *
 * Every message states what failed and what the user can do next. The gateway
 * error codes map onto these; a code without a message falls back to
 * `requestFailed` so the user never sees raw gateway text.
 */

/** Failure copy raised by the API client. */
export const errors = {
  credentialStorage: '无法读取已保存的连接。你可以重试，或重新连接桌面端。',
  requestFailed: '移动端请求失败，请稍后重试。',
  requestInvalid: '移动端请求无效，请重试。',
  /** `{status}` is the HTTP status the gateway answered with. */
  httpFailed: '移动端连接请求失败（HTTP {status}），请稍后重试。',
  gatewayInvalid: '移动网关地址无效，请检查连接设置。',
  savedGatewayInsecure: '已保存的桌面地址不再安全，连接凭据已清除，请重新配对桌面端。',
  insecureCredentialClearFailed: '已保存的桌面地址不再安全，手机不会使用该连接；请重新配对桌面端。',
  gatewayProtocol: '移动网关地址必须使用 HTTP 或 HTTPS。',
  requestTimeout: '请求超时，请检查网络。若刚刚发送了消息，请先确认会话是否已收到，再决定是否重试。',
  network: '无法连接桌面端，请检查网络或网关地址。',
  responseInvalid: '桌面端返回了无效响应，请稍后重试。',
  credentials: '移动端凭据无效，请重新连接桌面端。',
  notFound: '未找到请求的会话或操作。',
  desktopUnavailable: '桌面端当前不可用，请确认桌面端正在运行。',

  /** Shown when a render failure is caught; the session data stays on the desktop. */
  crashTitle: '页面出现问题',
  surfaceCrashTitle: '此区域渲染异常',
  surfaceCrashBody: '当前视图遇到意外数据无法展示，侧边栏与其他页面仍可正常使用。',
  crashBody: '刚才的页面无法显示。你的会话和草稿都在桌面端，不会丢失，重新加载即可继续。',

  qrGatewayInvalid: '二维码中的桌面网关地址无效。',
  pairingExpired: '该配对二维码已过期，请在桌面端重新生成。',
  pairingInvalid: '该配对二维码无效、已使用或已过期，请在桌面端重新生成。',
  pairingUnreachable: '无法连接桌面端，请确认二维码对应的网络地址可访问。',
  pairingResponseInvalid: '桌面端返回了无效的配对响应。',

  addressInvalid: '请输入有效的桌面端地址，例如 https://example.trycloudflare.com。',
  passwordRequired: '请输入桌面端显示的访问密码。',
  addressUnreachable: '无法连接桌面端，请确认地址可访问且桌面端已开启公网访问。',
  /** A plain-http address the platform blocked, so the user can switch origins. */
  addressBlockedCleartext:
    '该地址使用 http，系统已阻止明文连接。请改用桌面端显示的公网 https 地址，或在同一局域网的 http 地址。',
  loginResponseInvalid: '桌面端返回了无效的登录响应。',
  /** A public address without TLS would expose the password and every token. */
  addressInsecure: '公网地址必须使用 https。http 只能用于同一局域网或本机地址，请改用桌面端显示的 https 地址。',

  modelUnavailable: '所选模型当前不可用，请重新选择。',
  agentModeLocked: '会话已经开始，无法切换 Agent 模式。',
  agentPresetNotFound: '未找到所选 Agent 预设。',
  agentPresetLocked: '所选 Agent 预设当前不可用。',
  settingsRejected: '设置未被桌面端接受，请检查输入。',
  settingsConflict: '设置已被其他窗口修改，请重新加载后再试。',
} as const
