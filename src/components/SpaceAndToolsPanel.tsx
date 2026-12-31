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
import { createTranslator, type UiLocale } from '@/utils/i18n';
import { SliderControl } from './SliderControl';
import { Toggle } from './Toggle';
import styles from './EnhancersPanel.module.css';

interface Props {
  locale: UiLocale;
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

function formatBalance(val: number, locale: UiLocale): string {
  if (Math.abs(val) < 0.02) return locale === 'ru' ? 'Центр' : 'Center';
  const pct = Math.round(Math.abs(val) * 100);
  return val < 0 ? `L ${pct}%` : `R ${pct}%`;
}

export function SpaceAndToolsPanel({
  locale,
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
  const t = createTranslator(locale);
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
              {t(
                'Flattens your headphone frequency response as a separate layer under your EQ',
                'Выравнивает АЧХ ваших наушников поверх основного эквалайзера',
              )}
            </span>
          </div>
          <Toggle
            checked={autoeq.enabled}
            ariaLabel={t('Enable Headphone AutoEQ', 'Включить AutoEQ для наушников')}
            onChange={(enabled) =>
              onChangeAutoEq(
                { enabled },
                enabled ? t('AutoEQ on', 'AutoEQ вкл.') : t('AutoEQ off', 'AutoEQ выкл.'),
              )
            }
          />
        </div>

        <select
          className={styles.select}
          value={autoeq.modelId}
          aria-label={t('Headphone model for AutoEQ', 'Модель наушников для AutoEQ')}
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
            {activeProfile.bands.length} {t('filters', 'фильтров')} · Preamp{' '}
            {activeProfile.preampDb.toFixed(1)} dB
          </span>
          <span className={styles.sub}>
            {autoeq.enabled
              ? t('Correction active', 'Коррекция активна')
              : t('Disabled', 'Отключено')}
          </span>
        </div>
      </section>

      {/* 1b. Virtual 3D Spatial Audio (HRTF Virtual Speakers + Binaural Crossfeed) */}
      <section className={styles.card}>
        <div className={styles.header}>
          <div>
            <h3 className={styles.title}>
              {t('Virtual 3D Audio (HRTF + Crossfeed)', 'Виртуальный 3D-звук (HRTF + Crossfeed)')}
            </h3>
            <span className={styles.sub}>
              {locale === 'ru' ? activeSpatialSpec.descRu : activeSpatialSpec.descEn}
            </span>
          </div>
          <Toggle
            checked={spatial.enabled}
            ariaLabel={t('Enable Virtual 3D Audio', 'Включить виртуальный 3D-звук')}
            onChange={(enabled) =>
              onChangeSpatial(
                { enabled },
                enabled
                  ? t('Virtual 3D Audio on', 'Виртуальный 3D-звук вкл.')
                  : t('Virtual 3D Audio off', 'Виртуальный 3D-звук выкл.'),
              )
            }
          />
        </div>

        <div
          className={styles.modeBar}
          role="group"
          aria-label={t('3D spatial audio mode', 'Режим 3D-звука')}
        >
          {SPATIAL_MODES.map((id) => {
            const spec = SPATIAL_MODE_PRESETS[id];
            return (
              <button
                key={id}
                type="button"
                className={styles.modeBtn}
                disabled={!spatial.enabled}
                aria-pressed={spatial.mode === id}
                title={locale === 'ru' ? spec.descRu : spec.descEn}
                onClick={() =>
                  onChangeSpatial(
                    {
                      mode: id,
                      intensity: spec.intensity,
                      angleDeg: spec.angleDeg,
                      distanceM: spec.distanceM,
                      crossfeed: spec.crossfeed,
                    },
                    `3D: ${locale === 'ru' ? spec.labelRu : spec.labelEn}`,
                  )
                }
              >
                {locale === 'ru' ? spec.shortRu : spec.shortEn}
              </button>
            );
          })}
        </div>

        <div className={styles.sliders}>
          <SliderControl
            label={t('3D Depth (Wet)', 'Глубина 3D (Wet)')}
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
            label={t('Speaker Angle', 'Угол колонок')}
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
            label={t('Stage Distance', 'Дистанция сцены')}
            value={spatial.distanceM}
            min={0.6}
            max={3.0}
            step={0.1}
            defaultValue={1.4}
            disabled={!spatial.enabled}
            displayValue={`${spatial.distanceM.toFixed(1)} ${t('m', 'м')}`}
            onChange={(distanceM) => onChangeSpatial({ distanceM }, '3D Distance', 'sp-dist')}
          />
          <SliderControl
            label={t('Crossfeed (Head Shadow)', 'Crossfeed (Тень головы)')}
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
            <h3 className={styles.title}>
              {t('3D Space & Reverb', '3D-пространство и Реверберация')}
            </h3>
            <span className={styles.sub}>
              {t(
                'ConvolverNode · Low-Cut (bass trim), High-Cut, Pre-Delay & Decay',
                'ConvolverNode · Low-Cut (срез баса), High-Cut, Pre-Delay и Decay',
              )}
            </span>
          </div>
          <Toggle
            checked={reverb.enabled}
            ariaLabel={t('Enable Reverb', 'Включить 3D-пространство')}
            onChange={(enabled) =>
              onChangeReverb(
                { enabled },
                enabled ? t('Reverb on', '3D-комната вкл.') : t('Reverb off', '3D-комната выкл.'),
              )
            }
          />
        </div>

        <div
          className={styles.modeBar5}
          role="group"
          aria-label={t('Room preset', 'Тип помещения')}
        >
          {REVERB_SPACES.map((id) => {
            const spec = REVERB_SPACE_DEFAULTS[id];
            const label = locale === 'ru' ? spec.labelRu : spec.labelEn;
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
                    `Reverb: ${label}`,
                  )
                }
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className={styles.sliders}>
          <SliderControl
            label={t('Mix (Wet)', 'Глубина (Wet)')}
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
            label={t('Decay (Tail Length)', 'Decay (Длина хвоста)')}
            value={reverb.decaySec}
            min={0.3}
            max={5.0}
            step={0.1}
            defaultValue={1.2}
            disabled={!reverb.enabled}
            displayValue={`${reverb.decaySec.toFixed(1)} ${t('s', 'с')}`}
            onChange={(decaySec) => onChangeReverb({ decaySec }, 'Reverb Decay', 'rev-decay')}
          />
          <SliderControl
            label={t('Low-Cut (Bass Trim)', 'Low-Cut (Срез баса)')}
            value={reverb.lowCutHz}
            min={20}
            max={1000}
            step={10}
            defaultValue={140}
            disabled={!reverb.enabled}
            displayValue={
              reverb.lowCutHz <= 20 ? t('Off', 'Выкл.') : formatCutoffHz(reverb.lowCutHz)
            }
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
            displayValue={
              reverb.highCutHz >= 20000 ? t('Off', 'Выкл.') : formatCutoffHz(reverb.highCutHz)
            }
            onChange={(highCutHz) =>
              onChangeReverb({ highCutHz }, 'Reverb High-Cut', 'rev-highcut')
            }
          />
        </div>

        <SliderControl
          label={t('Pre-Delay', 'Pre-Delay (Задержка хвоста)')}
          value={reverb.preDelayMs}
          min={0}
          max={120}
          step={1}
          defaultValue={12}
          disabled={!reverb.enabled}
          displayValue={`${Math.round(reverb.preDelayMs)} ${t('ms', 'мс')}`}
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
              {t(
                'Real-time pitch shift (AudioWorklet) and playback speed',
                'Сдвиг тональности (AudioWorklet) и скорость воспроизведения',
              )}
            </span>
          </div>
          <div className={styles.inlineBtns}>
            <button
              type="button"
              className={styles.smallBtn}
              title={t('Reset Pitch and Tempo', 'Сбросить Pitch и Tempo')}
              onClick={() =>
                onChangePitch(
                  { semitones: 0, tempo: 1 },
                  t('Reset Pitch/Tempo', 'Сброс Pitch/Tempo'),
                )
              }
            >
              <RotateCcw size={13} />
            </button>
            <Toggle
              checked={pitch.enabled}
              ariaLabel={t('Enable Pitch & Tempo', 'Включить Pitch & Tempo')}
              onChange={(enabled) =>
                onChangePitch(
                  { enabled },
                  enabled
                    ? t('Pitch/Tempo on', 'Pitch/Tempo вкл.')
                    : t('Pitch/Tempo off', 'Pitch/Tempo выкл.'),
                )
              }
            />
          </div>
        </div>

        <SliderControl
          label={t('Pitch (Semitones)', 'Pitch (Тональность)')}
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
          label={t('Tempo (Playback Speed)', 'Tempo (Скорость медиа)')}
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
            <h3 className={styles.title}>
              {t('Audio Delay (Lip-Sync) & L/R Balance', 'Синхронизация (Delay) и Баланс L/R')}
            </h3>
            <span className={styles.sub}>
              {t(
                'Bluetooth/stream sync delay, stereo pan, and per-tab gain',
                'Задержка звука для Bluetooth/стримов, панорама и громкость вкладки',
              )}
            </span>
          </div>
          <Toggle
            checked={delay.enabled}
            ariaLabel={t('Enable audio delay', 'Включить задержку звука')}
            onChange={(enabled) =>
              onChangeDelay(
                { enabled },
                enabled ? t('Delay on', 'Delay вкл.') : t('Delay off', 'Delay выкл.'),
              )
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
          displayValue={`${Math.round(delay.delayMs)} ${t('ms', 'мс')}`}
          onChange={(delayMs) => onChangeDelay({ delayMs }, 'Audio Delay', 'lip-delay')}
        />
        <SliderControl
          label={t('Stereo Balance (L / R)', 'Баланс каналов (L / R)')}
          value={balance}
          min={-1}
          max={1}
          step={0.02}
          defaultValue={0}
          displayValue={formatBalance(balance, locale)}
          onChange={onChangeBalance}
        />
        <SliderControl
          label={t('Tab Volume (Mixer)', 'Громкость вкладки (Микшер)')}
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
                <h3 className={styles.title}>
                  {t('Scheduled Night Mode', 'Авто-ночной режим по расписанию')}
                </h3>
                <span className={styles.sub}>
                  {t(
                    'Automatically enables Night Mode + Limiter overnight and restores your preset in the morning',
                    'Сам включает Night Mode + Limiter в заданные часы и возвращает пресет утром',
                  )}
                </span>
              </div>
              <Toggle
                checked={nightSchedule.enabled}
                ariaLabel={t('Enable night schedule', 'Включить расписание ночного режима')}
                onChange={(enabled) => onChangeNightSchedule({ enabled })}
              />
            </div>

            <div className={styles.timeRow}>
              <Moon size={15} />
              <span>{t('From', 'С')}</span>
              <select
                className={styles.timeSelect}
                disabled={!nightSchedule.enabled}
                value={nightSchedule.startHour}
                aria-label={t('Night mode start hour', 'Час включения ночного режима')}
                onChange={(e) => onChangeNightSchedule({ startHour: Number(e.target.value) })}
              >
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
              <span>{t('to', 'до')}</span>
              <select
                className={styles.timeSelect}
                disabled={!nightSchedule.enabled}
                value={nightSchedule.endHour}
                aria-label={t('Night mode end hour', 'Час выключения ночного режима')}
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
                <h3 className={styles.title}>
                  {t('Tab Audio Recorder (REC)', 'Запись звука вкладки (REC)')}
                </h3>
                <span className={styles.sub}>
                  {t(
                    'Records post-DSP processed tab audio directly to a WebM file (Opus 192 kbps)',
                    'Записывает аудиопоток уже после всех эффектов DSP в файл WebM (Opus 192 kbps)',
                  )}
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
                ? t('Stop recording & save .webm', 'Остановить запись и сохранить .webm')
                : attached
                  ? t('Start recording tab audio', 'Начать запись звука вкладки')
                  : t('Connect a tab to Pulse+ first', 'Сначала подключите вкладку к Pulse+')}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
