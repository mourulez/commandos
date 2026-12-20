/** Browsers may deny fullscreen or orientation lock independently. */
export async function enterFullscreen() {
  if (!document.fullscreenEnabled || document.fullscreenElement) return
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' })
  } catch {
    return
  }

  try {
    await screen.orientation?.lock?.('landscape')
  } catch {
    // RotateDeviceOverlay remains available.
  }
}
