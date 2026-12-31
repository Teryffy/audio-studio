export interface DetectedAirPods {
  detected: boolean;
  label: string | null;
}

/**
 * Inspects browser media outputs for connected AirPods (when device labels are exposed).
 * Note: Chromium extensions cannot access Apple's proprietary Bluetooth AAP channel
 * to toggle AirPods hardware ANC chips — that remains controlled by macOS Control Center.
 */
export async function detectAirPodsDevice(): Promise<DetectedAirPods> {
  try {
    if (!navigator.mediaDevices?.enumerateDevices) {
      return { detected: false, label: null };
    }
    const devices = await navigator.mediaDevices.enumerateDevices();
    const match = devices.find(
      (d) =>
        (d.kind === 'audiooutput' || d.kind === 'audioinput') && /airpods/i.test(d.label ?? ''),
    );
    if (match?.label) {
      return { detected: true, label: match.label.replace(/^Default\s*-\s*/i, '').trim() };
    }
    return { detected: false, label: null };
  } catch {
    return { detected: false, label: null };
  }
}

/**
 * Requests microphone access once on the extension origin so the offscreen DSP engine
 * can perform real-time Conversation Awareness (auto-ducking playback when you speak).
 */
export async function ensureMicPermissionForConversation(): Promise<boolean> {
  try {
    if (!navigator.mediaDevices?.getUserMedia) return false;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video: false,
    });
    for (const track of stream.getTracks()) track.stop();
    return true;
  } catch {
    return false;
  }
}
