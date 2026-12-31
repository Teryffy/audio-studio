import { STEREO_MODE_WIDTH } from '@/dsp/presets';
import type {
  BassConfig,
  LoudnessConfig,
  StereoConfig,
  StereoMode,
  VoiceConfig,
} from '@/dsp/types';
import { SliderControl } from './SliderControl';
import { Toggle } from './Toggle';
import styles from './EnhancersPanel.module.css';

interface Props {
  bass: BassConfig;
  voice: VoiceConfig;
  stereo: StereoConfig;
  loudness: LoudnessConfig;
  onChangeBass: (patch: Partial<BassConfig>, label: string, key?: string) => void;
  onChangeVoice: (patch: Partial<VoiceConfig>, label: string, key?: string) => void;
  onChangeStereo: (patch: Partial<StereoConfig>, label: string, key?: string) => void;
  onChangeLoudness: (patch: Partial<LoudnessConfig>, label: string, key?: string) => void;
}

const STEREO_MODES: readonly { id: StereoMode; label: string }[] = [
  { id: 'mono', label: 'Mono' },
  { id: 'normal', label: 'Normal' },
  { id: 'wide', label: 'Wide' },
  { id: 'ultra-wide', label: 'Ultra Wide' },
];

export function EnhancersPanel({
  bass,
  voice,
  stereo,
  loudness,
  onChangeBass,
  onChangeVoice,
  onChangeStereo,
  onChangeLoudness,
}: Props) {
  return (
    <div className={styles.grid}>
      {/* Bass Processor */}
      <section className={styles.card}>
        <div className={styles.header}>
          <div>
            <h3 className={styles.title}>Bass Processor</h3>
            <span className={styles.sub}>Многополосный бас + ламповая гармоника Warmth</span>
          </div>
          <Toggle
            checked={bass.enabled}
            ariaLabel="Включить Bass Processor"
            onChange={(enabled) =>
              onChangeBass({ enabled }, enabled ? 'Bass Processor вкл.' : 'Bass Processor выкл.')
            }
          />
        </div>

        <div className={styles.sliders}>
          <SliderControl
            label="Bass (92 Hz)"
            value={bass.bass}
            min={0}
            max={100}
            step={1}
            defaultValue={0}
            disabled={!bass.enabled}
            displayValue={`${Math.round(bass.bass)}%`}
            onChange={(val) => onChangeBass({ bass: val }, 'Bass', 'bass-body')}
          />
          <SliderControl
            label="Sub Bass (46 Hz)"
            value={bass.subBass}
            min={0}
            max={100}
            step={1}
            defaultValue={0}
            disabled={!bass.enabled}
            displayValue={`${Math.round(bass.subBass)}%`}
            onChange={(val) => onChangeBass({ subBass: val }, 'Sub Bass', 'bass-sub')}
          />
          <SliderControl
            label="Warmth (Harmonics)"
            value={bass.warmth}
            min={0}
            max={100}
            step={1}
            defaultValue={0}
            disabled={!bass.enabled}
            displayValue={`${Math.round(bass.warmth)}%`}
            onChange={(val) => onChangeBass({ warmth: val }, 'Bass Warmth', 'bass-warmth')}
          />
          <SliderControl
            label="Punch (150 Hz)"
            value={bass.punch}
            min={0}
            max={100}
            step={1}
            defaultValue={0}
            disabled={!bass.enabled}
            displayValue={`${Math.round(bass.punch)}%`}
            onChange={(val) => onChangeBass({ punch: val }, 'Bass Punch', 'bass-punch')}
          />
        </div>
      </section>

      {/* Voice Enhancer */}
      <section className={styles.card}>
        <div className={styles.header}>
          <div>
            <h3 className={styles.title}>Voice Enhancer</h3>
            <span className={styles.sub}>Разборчивость речи, подавление шума и воздух</span>
          </div>
          <Toggle
            checked={voice.enabled}
            ariaLabel="Включить Voice Enhancer"
            onChange={(enabled) =>
              onChangeVoice({ enabled }, enabled ? 'Voice Enhancer вкл.' : 'Voice Enhancer выкл.')
            }
          />
        </div>

        <div className={styles.sliders}>
          <SliderControl
            label="Voice Presence"
            value={voice.presence}
            min={0}
            max={100}
            step={1}
            defaultValue={0}
            disabled={!voice.enabled}
            displayValue={`${Math.round(voice.presence)}%`}
            onChange={(presence) => onChangeVoice({ presence }, 'Voice Presence', 'v-pres')}
          />
          <SliderControl
            label="Dialogue Boost"
            value={voice.dialogueBoost}
            min={0}
            max={100}
            step={1}
            defaultValue={0}
            disabled={!voice.enabled}
            displayValue={`${Math.round(voice.dialogueBoost)}%`}
            onChange={(dialogueBoost) =>
              onChangeVoice({ dialogueBoost }, 'Dialogue Boost', 'v-dial')
            }
          />
          <SliderControl
            label="Noise Reduction"
            value={voice.noiseReduction}
            min={0}
            max={100}
            step={1}
            defaultValue={0}
            disabled={!voice.enabled}
            displayValue={`${Math.round(voice.noiseReduction)}%`}
            onChange={(noiseReduction) =>
              onChangeVoice({ noiseReduction }, 'Noise Reduction', 'v-nr')
            }
          />
          <SliderControl
            label="Air (11 kHz)"
            value={voice.air}
            min={0}
            max={100}
            step={1}
            defaultValue={0}
            disabled={!voice.enabled}
            displayValue={`${Math.round(voice.air)}%`}
            onChange={(air) => onChangeVoice({ air }, 'Voice Air', 'v-air')}
          />
          <SliderControl
            label="Clarity"
            value={voice.clarity}
            min={0}
            max={100}
            step={1}
            defaultValue={0}
            disabled={!voice.enabled}
            displayValue={`${Math.round(voice.clarity)}%`}
            onChange={(clarity) => onChangeVoice({ clarity }, 'Voice Clarity', 'v-clar')}
          />
        </div>
      </section>

      {/* Stereo Width */}
      <section className={styles.card}>
        <div className={styles.header}>
          <div>
            <h3 className={styles.title}>Stereo Width (Mid / Side)</h3>
            <span className={styles.sub}>Расширение сцены с сохранением моно-баса &lt; 140 Hz</span>
          </div>
          <Toggle
            checked={stereo.enabled}
            ariaLabel="Включить Stereo Width"
            onChange={(enabled) =>
              onChangeStereo({ enabled }, enabled ? 'Stereo Width вкл.' : 'Stereo Width выкл.')
            }
          />
        </div>

        <div className={styles.modeBar} role="group" aria-label="Режим стереобазы">
          {STEREO_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className={styles.modeBtn}
              disabled={!stereo.enabled}
              aria-pressed={stereo.mode === m.id}
              onClick={() =>
                onChangeStereo({ mode: m.id, width: STEREO_MODE_WIDTH[m.id] }, `Stereo: ${m.label}`)
              }
            >
              {m.label}
            </button>
          ))}
        </div>

        <SliderControl
          label="Stereo Width"
          value={Math.round(stereo.width * 100)}
          min={0}
          max={200}
          step={1}
          defaultValue={100}
          disabled={!stereo.enabled}
          displayValue={`${Math.round(stereo.width * 100)}%`}
          onChange={(pct) => {
            const width = pct / 100;
            const mode: StereoMode =
              pct < 15 ? 'mono' : pct <= 115 ? 'normal' : pct <= 165 ? 'wide' : 'ultra-wide';
            onChangeStereo({ width, mode }, 'Stereo Width', 'stereo-w');
          }}
        />
      </section>

      {/* Loudness Normalization */}
      <section className={styles.card}>
        <div className={styles.header}>
          <div>
            <h3 className={styles.title}>Loudness Normalization</h3>
            <span className={styles.sub}>Автовыравнивание громкости к целевому уровню LUFS</span>
          </div>
          <Toggle
            checked={loudness.enabled}
            ariaLabel="Включить Loudness Normalization"
            onChange={(enabled) =>
              onChangeLoudness(
                { enabled },
                enabled ? 'Loudness Normalization вкл.' : 'Loudness Normalization выкл.',
              )
            }
          />
        </div>

        <SliderControl
          label="Target Loudness"
          value={loudness.targetLufs}
          min={-24}
          max={-9}
          step={0.5}
          defaultValue={-14}
          disabled={!loudness.enabled}
          displayValue={`${loudness.targetLufs.toFixed(1)} LUFS`}
          onChange={(targetLufs) =>
            onChangeLoudness({ targetLufs }, 'Loudness Target', 'loud-target')
          }
        />
      </section>
    </div>
  );
}
