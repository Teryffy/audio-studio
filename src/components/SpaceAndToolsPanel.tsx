import { Circle, Headphones, Moon, RotateCcw, Square } from 'lucide-react';
import { REVERB_SPACE_DEFAULTS } from '@/audio-engine/reverbIr';
import { SPATIAL_MODE_PRESETS } from '@/audio-engine/spatial';
import { AUTOEQ_PROFILES, findAutoEqProfile } from '@/dsp/autoeq';
import type {
  AutoEqConfig,
  DelayConfig,
  PitchTempoConfig,
  ReverbConfig,
  ReverbSpace,
  SpatialConfig,
  SpatialMode,
} from '@/dsp/types';
import type { NightScheduleConfig } from '@/storage/schema';
import { SliderControl } from './SliderControl';
import { Toggle } from './Toggle';
import styles from './EnhancersPanel.module.css';

interface Props {
  autoeq: AutoEqConfig;
  reverb: ReverbConfig;
  spatial: SpatialConfig;
  pitch: PitchTempoConfig;
  delay: DelayConfig;
  balance: number;
  volumePct: number;
  nightSchedule: NightScheduleConfig;
  recording: boolean;
  attached: boolean;
  onChangeAutoEq: (patch: Partial<AutoEqConfig>, label: string) => void;
  onChangeReverb: (patch: Partial<ReverbConfig>, label: string, key?: string) => void;
  onChangeSpatial: (patch: Partial<SpatialConfig>, label: string, key?: string) => void;
  onChangePitch: (patch: Partial<PitchTempoConfig>, label: string, key?: string) => void;
  onChangeDelay: (patch: Partial<DelayConfig>, label: string, key?: string) => void;
  onChangeBalance: (balance: number) => void;
  onChangeVolume: (volumePct: number) => void;
  onChangeNightSchedule: (patch: Partial<NightScheduleConfig>) => void;
  onToggleRecording: () => void;
}

const REVERB_SPACES: readonly ReverbSpace[] = ['room', 'studio', 'plate', 'hall', 'concert'];
const SPATIAL_MODES: readonly SpatialMode[] = ['monitors', 'cinema', 'gaming', 'binaural'];

function formatCutoffHz(hz: number): string {
  return hz >= 1000 ? `${(hz / 1000).toFixed(1)} kHz` : `${Math.round(hz)} Hz`;
}

const HOURS = Array.from({ length: 24 }, (_, h) => h);

function formatBalance(val: number): string {
  if (Math.abs(val) < 0.02) return 'Центр';
  const pct = Math.round(Math.abs(val) * 100);
  return val < 0 ? `L ${pct}%` : `R ${pct}%`;
}

export function SpaceAndToolsPanel({
  autoeq,
  reverb,
  spatial,
  pitch,
  delay,
  balance,
  volumePct,
  nightSchedule,
  recording,
  attached,
  onChangeAutoEq,
  onChangeReverb,
  onChangeSpatial,
  onChangePitch,
  onChangeDelay,
  onChangeBalance,
  onChangeVolume,
  onChangeNightSchedule,
  onToggleRecording,
}: Props) {
  const activeProfile = findAutoEqProfile(autoeq.modelId) ?? AUTOEQ_PROFILES[0]!;
  const activeSpatialSpec = SPATIAL_MODE_PRESETS[spatial.mode] ?? SPATIAL_MODE_PRESETS.monitors;

  return (
    <div className={styles.grid}>
      {/* 1. Headphone AutoEQ */}
      <section className={styles.card}>
        <div className={styles.header}>
          <div>
            <h3 className={styles.title}>Headphone AutoEQ (Harman Target)</h3>
            <span className={styles.sub}>
              Выравнивает АЧХ ваших наушников поверх основного эквалайзера
            </span>
          </div>
          <Toggle
            checked={autoeq.enabled}
            ariaLabel="Включить AutoEQ для наушников"
            onChange={(enabled) =>
              onChangeAutoEq({ enabled }, enabled ? 'AutoEQ вкл.' : 'AutoEQ выкл.')
            }
          />
        </div>

        <select
          className={styles.select}
          value={autoeq.modelId}
          aria-label="Модель наушников для AutoEQ"
          onChange={(e) => {
            const p = findAutoEqProfile(e.target.value);
            onChangeAutoEq(
              { modelId: e.target.value, enabled: true },
              `AutoEQ: ${p?.name ?? e.target.value}`,
            );
          }}
        >
          {AUTOEQ_PROFILES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.brand} — {p.name}
            </option>
          ))}
        </select>

        <div className={styles.rowBetween}>
          <span className={styles.deviceBadge}>
            <Headphones size={13} />
            {activeProfile.bands.length} фильтров · Preamp {activeProfile.preampDb.toFixed(1)} dB
          </span>
          <span className={styles.sub}>{autoeq.enabled ? 'Коррекция активна' : 'Отключено'}</span>
        </div>
      </section>

      {/* 1b. Virtual 3D Spatial Audio (HRTF Virtual Speakers + Binaural Crossfeed) */}
      <section className={styles.card}>
        <div className={styles.header}>
          <div>
            <h3 className={styles.title}>Виртуальный 3D-звук (HRTF + Crossfeed)</h3>
            <span className={styles.sub}>{activeSpatialSpec.description}</span>
          </div>
          <Toggle
            checked={spatial.enabled}
            ariaLabel="Включить виртуальный 3D-звук"
            onChange={(enabled) =>
              onChangeSpatial(
                { enabled },
                enabled ? 'Виртуальный 3D-звук вкл.' : 'Виртуальный 3D-звук выкл.',
              )
            }
          />
        </div>

        <div className={styles.modeBar} role="group" aria-label="Режим 3D-звука">
          {SPATIAL_MODES.map((id) => {
            const spec = SPATIAL_MODE_PRESETS[id];
            return (
              <button
                key={id}
                type="button"
                className={styles.modeBtn}
                disabled={!spatial.enabled}
                aria-pressed={spatial.mode === id}
                title={spec.description}
                onClick={() =>
                  onChangeSpatial(
                    {
                      mode: id,
                      intensity: spec.intensity,
                      angleDeg: spec.angleDeg,
                      distanceM: spec.distanceM,
                      crossfeed: spec.crossfeed,
                    },
                    `3D: ${spec.label}`,
                  )
                }
              >
                {spec.shortLabel}
              </button>
            );
          })}
        </div>

        <div className={styles.sliders}>
          <SliderControl
            label="Глубина 3D (Wet)"
            value={spatial.intensity}
            min={0}
            max={100}
            step={1}
            defaultValue={70}
            disabled={!spatial.enabled}
            displayValue={`${Math.round(spatial.intensity)}%`}
            onChange={(intensity) => onChangeSpatial({ intensity }, '3D Depth', 'sp-int')}
          />
          <SliderControl
            label="Угол колонок"
            value={spatial.angleDeg}
            min={15}
            max={90}
            step={1}
            defaultValue={32}
            disabled={!spatial.enabled}
            displayValue={`±${Math.round(spatial.angleDeg)}°`}
            onChange={(angleDeg) => onChangeSpatial({ angleDeg }, '3D Speaker Angle', 'sp-ang')}
          />
          <SliderControl
            label="Дистанция сцены"
            value={spatial.distanceM}
            min={0.6}
            max={3.0}
            step={0.1}
            defaultValue={1.4}
            disabled={!spatial.enabled}
            displayValue={`${spatial.distanceM.toFixed(1)} м`}
            onChange={(distanceM) => onChangeSpatial({ distanceM }, '3D Distance', 'sp-dist')}
          />
          <SliderControl
            label="Crossfeed (Тень головы)"
            value={spatial.crossfeed}
            min={0}
            max={100}
            step={1}
            defaultValue={40}
            disabled={!spatial.enabled}
            displayValue={`${Math.round(spatial.crossfeed)}%`}
            onChange={(crossfeed) => onChangeSpatial({ crossfeed }, '3D Crossfeed', 'sp-cf')}
          />
        </div>
      </section>

      {/* 2. 3D Space / Convolver Reverb */}
      <section className={styles.card}>
        <div className={styles.header}>
          <div>
            <h3 className={styles.title}>3D-пространство и Реверберация</h3>
            <span className={styles.sub}>
              ConvolverNode · Low-Cut (срез баса), High-Cut, Pre-Delay и Decay
            </span>
          </div>
          <Toggle
            checked={reverb.enabled}
            ariaLabel="Включить 3D-пространство"
            onChange={(enabled) =>
              onChangeReverb({ enabled }, enabled ? '3D-комната вкл.' : '3D-комната выкл.')
            }
          />
        </div>

        <div className={styles.modeBar5} role="group" aria-label="Тип помещения">
          {REVERB_SPACES.map((id) => {
            const spec = REVERB_SPACE_DEFAULTS[id];
            return (
              <button
                key={id}
                type="button"
                className={styles.modeBtn}
                disabled={!reverb.enabled}
                aria-pressed={reverb.space === id}
                onClick={() =>
                  onChangeReverb(
                    { space: id, decaySec: spec.decaySec, preDelayMs: spec.preDelayMs },
                    `3D: ${spec.label}`,
                  )
                }
              >
                {spec.label}
              </button>
            );
          })}
        </div>

        <div className={styles.sliders}>
          <SliderControl
            label="Глубина (Wet)"
            value={reverb.wet}
            min={0}
            max={100}
            step={1}
            defaultValue={22}
            disabled={!reverb.enabled}
            displayValue={`${Math.round(reverb.wet)}%`}
            onChange={(wet) => onChangeReverb({ wet }, '3D Reverb Mix', 'rev-wet')}
          />
          <SliderControl
            label="Decay (Длина хвоста)"
            value={reverb.decaySec}
            min={0.3}
            max={5.0}
            step={0.1}
            defaultValue={1.2}
            disabled={!reverb.enabled}
            displayValue={`${reverb.decaySec.toFixed(1)} с`}
            onChange={(decaySec) => onChangeReverb({ decaySec }, 'Reverb Decay', 'rev-decay')}
          />
          <SliderControl
            label="Low-Cut (Срез баса)"
            value={reverb.lowCutHz}
            min={20}
            max={1000}
            step={10}
            defaultValue={140}
            disabled={!reverb.enabled}
            displayValue={reverb.lowCutHz <= 20 ? 'Выкл.' : formatCutoffHz(reverb.lowCutHz)}
            onChange={(lowCutHz) => onChangeReverb({ lowCutHz }, 'Reverb Low-Cut', 'rev-lowcut')}
          />
          <SliderControl
            label="High-Cut (Damping)"
            value={reverb.highCutHz}
            min={1500}
            max={20000}
            step={100}
            defaultValue={9500}
            disabled={!reverb.enabled}
            displayValue={reverb.highCutHz >= 20000 ? 'Выкл.' : formatCutoffHz(reverb.highCutHz)}
            onChange={(highCutHz) =>
              onChangeReverb({ highCutHz }, 'Reverb High-Cut', 'rev-highcut')
            }
          />
        </div>

        <SliderControl
          label="Pre-Delay (Задержка хвоста)"
          value={reverb.preDelayMs}
          min={0}
          max={120}
          step={1}
          defaultValue={12}
          disabled={!reverb.enabled}
          displayValue={`${Math.round(reverb.preDelayMs)} мс`}
          onChange={(preDelayMs) =>
            onChangeReverb({ preDelayMs }, 'Reverb Pre-Delay', 'rev-predelay')
          }
        />
      </section>

      {/* 3. Pitch & Tempo */}
      <section className={styles.card}>
        <div className={styles.header}>
          <div>
            <h3 className={styles.title}>Pitch &amp; Tempo</h3>
            <span className={styles.sub}>
              Сдвиг тональности (AudioWorklet) и скорость воспроизведения
            </span>
          </div>
          <div className={styles.inlineBtns}>
            <button
              type="button"
              className={styles.smallBtn}
              title="Сбросить Pitch и Tempo"
              onClick={() => onChangePitch({ semitones: 0, tempo: 1 }, 'Сброс Pitch/Tempo')}
            >
              <RotateCcw size={13} />
            </button>
            <Toggle
              checked={pitch.enabled}
              ariaLabel="Включить Pitch & Tempo"
              onChange={(enabled) =>
                onChangePitch({ enabled }, enabled ? 'Pitch/Tempo вкл.' : 'Pitch/Tempo выкл.')
              }
            />
          </div>
        </div>

        <SliderControl
          label="Pitch (Тональность)"
          value={pitch.semitones}
          min={-12}
          max={12}
          step={0.5}
          defaultValue={0}
          disabled={!pitch.enabled}
          displayValue={`${pitch.semitones > 0 ? '+' : ''}${pitch.semitones.toFixed(1)} st`}
          onChange={(semitones) => onChangePitch({ semitones }, 'Pitch Shift', 'pitch-st')}
        />
        <SliderControl
          label="Tempo (Скорость медиа)"
          value={pitch.tempo}
          min={0.5}
          max={2}
          step={0.05}
          defaultValue={1}
          disabled={!pitch.enabled}
          displayValue={`${pitch.tempo.toFixed(2)}×`}
          onChange={(tempo) => onChangePitch({ tempo }, 'Tempo', 'pitch-tempo')}
        />
      </section>

      {/* 4. Delay (Lip-Sync), Stereo Balance & Tab Volume */}
      <section className={styles.card}>
        <div className={styles.header}>
          <div>
            <h3 className={styles.title}>Синхронизация (Delay) и Баланс L/R</h3>
            <span className={styles.sub}>
              Задержка звука для Bluetooth/стримов, панорама и громкость вкладки
            </span>
          </div>
          <Toggle
            checked={delay.enabled}
            ariaLabel="Включить задержку звука"
            onChange={(enabled) =>
              onChangeDelay({ enabled }, enabled ? 'Delay вкл.' : 'Delay выкл.')
            }
          />
        </div>

        <SliderControl
          label="Audio Delay (Lip-Sync)"
          value={delay.delayMs}
          min={0}
          max={500}
          step={5}
          defaultValue={0}
          disabled={!delay.enabled}
          displayValue={`${Math.round(delay.delayMs)} мс`}
          onChange={(delayMs) => onChangeDelay({ delayMs }, 'Audio Delay', 'lip-delay')}
        />
        <SliderControl
          label="Баланс каналов (L / R)"
          value={balance}
          min={-1}
          max={1}
          step={0.02}
          defaultValue={0}
          displayValue={formatBalance(balance)}
          onChange={onChangeBalance}
        />
        <SliderControl
          label="Громкость вкладки (Микшер)"
          value={volumePct}
          min={0}
          max={300}
          step={1}
          defaultValue={100}
          displayValue={`${Math.round(volumePct)}%`}
          onChange={onChangeVolume}
        />
      </section>

      {/* 5. Auto Night Mode Schedule + Tab Audio Recorder */}
      <section className={`${styles.card} ${styles.cardWide}`}>
        <div className={styles.scheduleGrid}>
          <div className={styles.scheduleCol}>
            <div className={styles.header}>
              <div>
                <h3 className={styles.title}>Авто-ночной режим по расписанию</h3>
                <span className={styles.sub}>
                  Сам включает Night Mode + Limiter в заданные часы и возвращает пресет утром
                </span>
              </div>
              <Toggle
                checked={nightSchedule.enabled}
                ariaLabel="Включить расписание ночного режима"
                onChange={(enabled) => onChangeNightSchedule({ enabled })}
              />
            </div>

            <div className={styles.timeRow}>
              <Moon size={15} />
              <span>С</span>
              <select
                className={styles.timeSelect}
                disabled={!nightSchedule.enabled}
                value={nightSchedule.startHour}
                aria-label="Час включения ночного режима"
                onChange={(e) => onChangeNightSchedule({ startHour: Number(e.target.value) })}
              >
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
              <span>до</span>
              <select
                className={styles.timeSelect}
                disabled={!nightSchedule.enabled}
                value={nightSchedule.endHour}
                aria-label="Час выключения ночного режима"
                onChange={(e) => onChangeNightSchedule({ endHour: Number(e.target.value) })}
              >
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className={styles.scheduleCol}>
            <div className={styles.header}>
              <div>
                <h3 className={styles.title}>Запись звука вкладки (REC)</h3>
                <span className={styles.sub}>
                  Записывает аудиопоток уже после всех эффектов DSP в файл WebM (Opus 192 kbps)
                </span>
              </div>
            </div>

            <button
              type="button"
              className={`${styles.recBtn} ${recording ? styles.recBtnLive : ''}`}
              disabled={!attached && !recording}
              onClick={onToggleRecording}
            >
              {recording ? (
                <Square size={14} fill="currentColor" />
              ) : (
                <Circle size={14} fill="currentColor" />
              )}
              {recording
                ? 'Остановить запись и сохранить .webm'
                : attached
                  ? 'Начать запись звука вкладки'
                  : 'Сначала подключите вкладку к Pulse+'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
