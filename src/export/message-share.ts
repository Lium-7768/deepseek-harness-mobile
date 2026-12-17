import { t as message } from '@/locale'
import { showSnackbar } from '@/state/snackbar'
import { Share } from 'react-native'

/** Threshold above which a Markdown response is shared as a `.md` file rather than inline text. */
export const MESSAGE_SHARE_FILE_THRESHOLD_BYTES = 32_768

/** Decides whether a message payload is short enough for inline text share vs `.md` file attachment. */
export function messageShareMode(text: string): 'empty' | 'text' | 'file' {
  if (text.trim() === '') return 'empty'
  const byteLength = new TextEncoder().encode(text).byteLength
  return byteLength > MESSAGE_SHARE_FILE_THRESHOLD_BYTES ? 'file' : 'text'
}

/**
 * Opens the native iOS/Android share sheet for a single assistant response.
 *
 * @param text - Assistant Markdown content.
 */
export async function shareAssistantMessage(text: string): Promise<void> {
  const mode = messageShareMode(text)
  if (mode === 'empty') return
  if (mode === 'text') {
    try {
      await Share.share({ message: text })
    } catch {
      showSnackbar(message('conversation.shareFailed'))
    }
    return
  }
  try {
    const [Sharing, { File, Paths }] = await Promise.all([import('expo-sharing'), import('expo-file-system')])
    if (!(await Sharing.isAvailableAsync())) {
      await Share.share({ message: text })
      return
    }
    const file = new File(Paths.cache, `dsh-reply-${Date.now()}.md`)
    file.create({ overwrite: true })
    file.write(text)
    try {
      await Sharing.shareAsync(file.uri, {
        dialogTitle: message('conversation.shareMessage'),
        mimeType: 'text/markdown',
      })
    } finally {
      try {
        if (file.exists) file.delete()
      } catch {
        // Temporary share file cleanup errors do not affect the completed share.
      }
    }
  } catch {
    showSnackbar(message('conversation.shareFailed'))
  }
}
