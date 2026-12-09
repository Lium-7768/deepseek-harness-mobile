import {
  ATTACHMENT_DRAFT_BUDGET_BYTES,
  MAX_ATTACHMENTS,
  attachmentsWithinBudget,
  formatAttachmentBytes,
} from '@/components/attachment-policy'
import type { DraftImage } from '@/components/composer-types'
import { tapFeedback } from '@/components/haptics'
import { prepareAttachment } from '@/components/image-attachments'
import { format, t as message } from '@/locale'
import { showSnackbar } from '@/state/snackbar'
import * as ImagePicker from 'expo-image-picker'
import { useState, type Dispatch, type SetStateAction } from 'react'
import { Alert } from 'react-native'

export function useComposerAttachments(controlsDisabled: boolean): {
  readonly chooseImageSource: () => void
  readonly draftImages: DraftImage[]
  readonly pasteClipboardImage: () => Promise<void>
  readonly setDraftImages: Dispatch<SetStateAction<DraftImage[]>>
} {
  const [draftImages, setDraftImages] = useState<DraftImage[]>([])

  const appendImages = async (assets: ImagePicker.ImagePickerAsset[]): Promise<void> => {
    const room = MAX_ATTACHMENTS - draftImages.length
    if (room <= 0) {
      // The desktop names the cap instead of silently ignoring the pick.
      Alert.alert(message('composer.imageAddFailedTitle'), format('composer.imageTooMany', { count: MAX_ATTACHMENTS }))
      return
    }
    if (assets.length > room)
      Alert.alert(
        message('composer.imageAddFailedTitle'),
        format('composer.imageTooManyPartial', {
          count: MAX_ATTACHMENTS,
          skipped: assets.length - room,
        }),
      )
    const sliced = assets.slice(0, room)
    const prepared = await Promise.all(
      sliced.map((asset) =>
        prepareAttachment({
          ...(asset.width === null ? {} : { width: asset.width }),
          ...(asset.height === null ? {} : { height: asset.height }),
          ...(asset.fileName ? { name: asset.fileName } : {}),
          uri: asset.uri,
        }).catch(() => undefined),
      ),
    )
    const usable = prepared.filter((image): image is DraftImage => image !== undefined)
    if (usable.length === 0) {
      Alert.alert(message('composer.imageAddFailedTitle'), message('composer.imageAddFailedBody'))
      return
    }
    const accepted: DraftImage[] = []
    let skipped = sliced.length - usable.length
    for (const image of usable) {
      if (attachmentsWithinBudget([...draftImages, ...accepted, image])) accepted.push(image)
      else skipped += 1
    }
    if (accepted.length > 0) setDraftImages((current) => [...current, ...accepted].slice(0, MAX_ATTACHMENTS))
    if (skipped > 0)
      Alert.alert(
        message('composer.imageSkippedTitle'),
        format('composer.imageSkippedBody', {
          count: skipped,
          limit: formatAttachmentBytes(ATTACHMENT_DRAFT_BUDGET_BYTES),
        }),
      )
    if (accepted.length > 0) tapFeedback()
  }
  const pickImage = async (): Promise<void> => {
    if (controlsDisabled || draftImages.length >= MAX_ATTACHMENTS) return
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        allowsMultipleSelection: true,
        base64: false,
        mediaTypes: ['images'],
        quality: 1,
        selectionLimit: MAX_ATTACHMENTS - draftImages.length,
      })
      if (!result.canceled) await appendImages(result.assets)
    } catch {
      Alert.alert(message('composer.photoLibraryFailedTitle'), message('composer.photoLibraryFailedBody'))
    }
  }
  const captureImage = async (): Promise<void> => {
    if (controlsDisabled || draftImages.length >= MAX_ATTACHMENTS) return
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync()
      if (!permission.granted) {
        Alert.alert(message('composer.cameraPermissionTitle'), message('composer.cameraPermissionBody'))
        return
      }
      const result = await ImagePicker.launchCameraAsync({ base64: false, mediaTypes: ['images'], quality: 1 })
      if (!result.canceled) await appendImages(result.assets)
    } catch {
      Alert.alert(message('composer.cameraFailedTitle'), message('composer.cameraFailedBody'))
    }
  }
  const pasteClipboardImage = async (): Promise<void> => {
    if (controlsDisabled || draftImages.length >= MAX_ATTACHMENTS) return
    try {
      const Clipboard = await import('expo-clipboard')
      const hasImg = await Clipboard.hasImageAsync()
      if (!hasImg) {
        showSnackbar(message('composer.clipboardNoImage'))
        return
      }
      const pasted = await Clipboard.getImageAsync({ format: 'jpeg', jpegQuality: 0.92 })
      if (!pasted?.data) {
        showSnackbar(message('composer.clipboardNoImage'))
        return
      }
      const rawBase64 = pasted.data.replace(/^data:image\/[^;]+;base64,/, '')
      const { File, Paths } = await import('expo-file-system')
      const tempFile = new File(Paths.cache, `dsh-clipboard-${Date.now()}.jpg`)
      tempFile.create({ overwrite: true })
      tempFile.write(rawBase64, { encoding: 'base64' })
      try {
        await appendImages([
          {
            uri: tempFile.uri,
            width: pasted.size?.width ?? 0,
            height: pasted.size?.height ?? 0,
            fileName: `clipboard-${Date.now()}.jpg`,
          } as ImagePicker.ImagePickerAsset,
        ])
      } finally {
        try {
          if (tempFile.exists) tempFile.delete()
        } catch {
          // Ignore temporary clipboard cache cleanup failures.
        }
      }
    } catch {
      Alert.alert(message('composer.imageAddFailedTitle'), message('composer.imageAddFailedBody'))
    }
  }
  const chooseImageSource = (): void => {
    if (controlsDisabled || draftImages.length >= MAX_ATTACHMENTS) return
    Alert.alert(message('composer.addImage'), message('composer.addImageDetail'), [
      { text: message('composer.takePhoto'), onPress: () => void captureImage() },
      { text: message('composer.choosePhoto'), onPress: () => void pickImage() },
      { text: message('common.cancel'), style: 'cancel' },
    ])
  }
  return { chooseImageSource, draftImages, pasteClipboardImage, setDraftImages }
}
