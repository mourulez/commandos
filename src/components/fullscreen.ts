/** Browsers may deny fullscreen or orientation lock independently. */
export async function enterFullscreen() {
  if (document.fullscreenElement) return true
  if (!document.fullscreenEnabled) return false
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' })
  } catch {
    return false
  }

  try {
    await screen.orientation?.lock?.('landscape')
  } catch {
    // RotateDeviceOverlay remains available.
  }
  return true
}
