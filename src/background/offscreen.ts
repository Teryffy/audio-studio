const OFFSCREEN_PATH = 'offscreen/index.html';
let creating: Promise<void> | null = null;

/**
 * Ensures the singleton Offscreen Document hosting the Web Audio API +
 * AudioWorklet DSP engine is running.
 */
export async function ensureOffscreenAudioHost(): Promise<void> {
  const url = chrome.runtime.getURL(OFFSCREEN_PATH);
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    documentUrls: [url],
  });
  if (contexts.length > 0) return;

  creating ??= chrome.offscreen
    .createDocument({
      url: OFFSCREEN_PATH,
      reasons: [chrome.offscreen.Reason.USER_MEDIA, chrome.offscreen.Reason.AUDIO_PLAYBACK],
      justification:
        'Real-time Web Audio API and AudioWorklet DSP processing (EQ, Compressor, Limiter, FFT) for captured tab audio.',
    })
    .finally(() => {
      creating = null;
    });
  await creating;
}
