export interface AccessibilitySettings {
  highContrast: boolean
  reduceMotion: boolean
}

export interface AccessibilityDataset {
  highContrast: 'true' | 'false'
  reduceMotion: 'true' | 'false'
}

export function effectiveReduceMotion(explicit: boolean, osPrefersReducedMotion: boolean): boolean {
  return explicit || osPrefersReducedMotion
}

export function accessibilityDataset(
  settings: AccessibilitySettings,
  osPrefersReducedMotion: boolean
): AccessibilityDataset {
  return {
    highContrast: settings.highContrast ? 'true' : 'false',
    reduceMotion: effectiveReduceMotion(settings.reduceMotion, osPrefersReducedMotion)
      ? 'true'
      : 'false'
  }
}
