import { describe, expect, it, vi } from 'vitest'
import { extractLeadingSlashCommand, submitSessionInput } from '@/components/command-submit-logic'
import type { MobileApi } from '@/api/mobile-api'

describe('slash command extraction and adjudication', () => {
  it('extracts leading /command tokens and image attachments using desktop syntax', () => {
    expect(extractLeadingSlashCommand([{ type: 'text', text: '/plan on' }])).toEqual({
      attachments: [],
      line: '/plan on',
      name: 'plan',
    })
    expect(
      extractLeadingSlashCommand([
        { type: 'text', text: '  /goal Ship release  ' },
        { type: 'image', mediaType: 'image/png', data: 'YWJj', name: 'shot.png' },
      ]),
    ).toEqual({
      attachments: [{ kind: 'image', mediaType: 'image/png', data: 'YWJj' }],
      line: '/goal Ship release',
      name: 'goal',
    })
    expect(extractLeadingSlashCommand([{ type: 'text', text: 'hello /plan' }])).toBeUndefined()
    expect(extractLeadingSlashCommand([{ type: 'text', text: '/UPPER invalid' }])).toBeUndefined()
  })

  it('executes registered desktop commands without forwarding literal text to sendMessage', async () => {
    const api = {
      executeCommand: vi.fn().mockResolvedValue({
        executed: true,
        commandId: 'cmd-1',
        result: { kind: 'success', text: 'Plan mode enabled' },
      }),
      sendMessage: vi.fn(),
    } as unknown as MobileApi

    const res = await submitSessionInput(api, 's1', [{ type: 'text', text: '/plan on' }], 'queue')
    expect(res).toEqual({ kind: 'command', commandId: 'cmd-1', text: 'Plan mode enabled' })
    expect(api.executeCommand).toHaveBeenCalledExactlyOnceWith('s1', '/plan on', [])
    expect(api.sendMessage).not.toHaveBeenCalled()
  })

  it('falls through to sendMessage when commands/execute reports an unregistered skill name', async () => {
    const api = {
      executeCommand: vi.fn().mockResolvedValue({ executed: false }),
      sendMessage: vi.fn().mockResolvedValue({ accepted: true }),
    } as unknown as MobileApi

    const content = [{ type: 'text' as const, text: '/review-pr check mobile changes' }]
    const res = await submitSessionInput(api, 's1', content, 'steer')
    expect(res).toEqual({ kind: 'prompt' })
    expect(api.executeCommand).toHaveBeenCalledExactlyOnceWith('s1', '/review-pr check mobile changes', [])
    expect(api.sendMessage).toHaveBeenCalledExactlyOnceWith('s1', content, 'steer')
  })

  it('throws the desktop command failure message when commands/execute returns error', async () => {
    const api = {
      executeCommand: vi.fn().mockResolvedValue({
        executed: true,
        commandId: 'cmd-2',
        result: { kind: 'error', text: 'Cannot change permission while turn is running' },
      }),
      sendMessage: vi.fn(),
    } as unknown as MobileApi

    await expect(submitSessionInput(api, 's1', [{ type: 'text', text: '/permission read-only' }])).rejects.toThrow(
      'Cannot change permission while turn is running',
    )
    expect(api.sendMessage).not.toHaveBeenCalled()
  })
})
