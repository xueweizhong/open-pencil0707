import { describe, expect, test } from 'bun:test'

import { useFontSettings, type FontSettingsActions } from '@/components/FontSettings/use'

function actions(overrides: Partial<FontSettingsActions> = {}): FontSettingsActions {
  let accessState: ReturnType<FontSettingsActions['localFontAccessState']> = 'prompt'
  return {
    localFontAccessState() {
      return accessState
    },
    async requestLocalFontAccess() {
      accessState = 'granted'
      return ['Inter']
    },
    ...overrides
  }
}

describe('useFontSettings', () => {
  test('refreshes local font access state without touching downloaded font cache', async () => {
    let accessState: ReturnType<FontSettingsActions['localFontAccessState']> = 'prompt'
    const settings = useFontSettings(actions())

    expect('cacheCount' in settings).toBe(false)
    expect('cacheSize' in settings).toBe(false)
    expect('cacheUpdatedLabel' in settings).toBe(false)
    expect('clearCache' in settings).toBe(false)
    expect('downloadFallbacks' in settings).toBe(false)

    const refreshed = useFontSettings(
      actions({
        localFontAccessState() {
          return accessState
        }
      })
    )
    accessState = 'granted'

    await refreshed.refreshState()

    expect(refreshed.accessState.value).toBe('granted')
    expect(settings.accessStateLabel.value).toBe('Not requested')
    expect(settings.canRequestLocalFonts.value).toBe(true)
    expect(refreshed.busyAction.value).toBeNull()
  })

  test('requests local font access and updates status', async () => {
    const settings = useFontSettings(actions())

    await settings.requestAccess()

    expect(settings.accessState.value).toBe('granted')
    expect(settings.accessStateLabel.value).toBe('Enabled')
    expect(settings.canRequestLocalFonts.value).toBe(false)
    expect(settings.status.value).toBe('Local font access enabled.')
    expect(settings.busyAction.value).toBeNull()
  })

  test('reports action failures without leaving busy state stuck', async () => {
    const settings = useFontSettings(
      actions({
        async requestLocalFontAccess() {
          throw new Error('denied')
        }
      })
    )

    await settings.requestAccess()

    expect(settings.status.value).toBe('Local font access was not granted.')
    expect(settings.busyAction.value).toBeNull()
  })
})
