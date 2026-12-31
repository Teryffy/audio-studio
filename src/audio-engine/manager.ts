import type { DspConfig, MeterSnapshot } from '@/dsp/types';
import { AudioStudioGraph } from './graph';

interface TabSession {
  tabId: number;
  graph: AudioStudioGraph;
  dsp: DspConfig;
}

interface LegacyTabAudioConstraints extends MediaTrackConstraints {
  mandatory?: {
    chromeMediaSource: 'tab';
    chromeMediaSourceId: string;
  };
}

/**
 * Manages live Web Audio API DSP sessions inside the offscreen document.
 * Supports simultaneous processing of multiple captured browser tabs.
 */
export class AudioEngineManager {
  private readonly sessions = new Map<number, TabSession>();

  async attach(tabId: number, streamId: string, dsp: DspConfig): Promise<void> {
    await this.detach(tabId);

    const constraints: MediaStreamConstraints = {
      audio: {
        mandatory: {
          chromeMediaSource: 'tab',
          chromeMediaSourceId: streamId,
        },
      } as LegacyTabAudioConstraints,
      video: false,
    };

    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    const graph = await AudioStudioGraph.create(stream, dsp);

    // Auto-cleanup if Chrome stops the capture track externally (e.g. tab closed).
    for (const track of stream.getTracks()) {
      track.addEventListener('ended', () => {
        void this.detach(tabId);
      });
    }

    this.sessions.set(tabId, { tabId, graph, dsp });
  }

  async detach(tabId: number): Promise<void> {
    const existing = this.sessions.get(tabId);
    if (!existing) return;
    this.sessions.delete(tabId);
    await existing.graph.destroy();
  }

  updateDsp(tabId: number, dsp: DspConfig): void {
    const session = this.sessions.get(tabId);
    if (!session) return;
    session.dsp = dsp;
    session.graph.applyConfig(dsp);
  }

  sampleMeters(tabId: number): MeterSnapshot | null {
    const session = this.sessions.get(tabId);
    if (!session) return null;
    return session.graph.sampleMeters();
  }

  listTabIds(): number[] {
    return [...this.sessions.keys()];
  }

  startRecording(tabId: number): void {
    const session = this.sessions.get(tabId);
    if (!session) throw new Error('Подключите вкладку к Pulse+ перед началом записи.');
    session.graph.startRecording();
  }

  async stopRecording(tabId: number) {
    const session = this.sessions.get(tabId);
    if (!session) throw new Error('Вкладка отключена от Pulse+.');
    return session.graph.stopRecording();
  }

  isRecording(tabId: number): boolean {
    return this.sessions.get(tabId)?.graph.isRecording() ?? false;
  }
}
