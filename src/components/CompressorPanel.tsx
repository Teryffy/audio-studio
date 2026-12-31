import { COMPRESSOR_PRESETS } from '@/dsp/presets';
import type { CompressorConfig, CompressorPresetId, LimiterConfig } from '@/dsp/types';
import { createTranslator, type UiLocale } from '@/utils/i18n';
import { formatDb } from '@/utils/math';
import { SliderControl } from './SliderControl';
import { Toggle } from './Toggle';
import styles from './CompressorPanel.module.css';

interface Props {
  locale: UiLocale;
  compressor: CompressorConfig;
  limiter: LimiterConfig;
  onChangeCompressor: (
    patch: Partial<CompressorConfig>,
    label: string,
    coalesceKey?: string,
  ) => void;
  onChangeLimiter: (patch: Partial<LimiterConfig>, label: string, coalesceKey?: string) => void;
}

function buildTransferPath(c: CompressorConfig): string {
  const pts: string[] = [];
  const halfKnee = c.knee / 2;
  for (let i = 0; i <= 40; i++) {
    const inDb = -60 + (i / 40) * 60;
    let outDb: number;
    if (2 * (inDb - c.threshold) < -c.knee) {
      outDb = inDb;
    } else if (2 * Math.abs(inDb - c.threshold) <= c.knee && c.knee > 0) {
      const diff = inDb - c.threshold + halfKnee;
      outDb = inDb + ((1 / c.ratio - 1) * diff * diff) / (2 * c.knee);
    } else {
      outDb = c.threshold + (inDb - c.threshold) / c.ratio;
    }
    const x = ((inDb + 60) / 60) * 140 + 5;
    const y = 145 - ((Math.max(-60, Math.min(0, outDb)) + 60) / 60) * 140;
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

export function CompressorPanel({
  locale,
  compressor,
  limiter,
  onChangeCompressor,
  onChangeLimiter,
}: Props) {
  const t = createTranslator(locale);
  const presetEntries = Object.entries(COMPRESSOR_PRESETS) as [
    Exclude<CompressorPresetId, 'custom'>,
    (typeof COMPRESSOR_PRESETS)[Exclude<CompressorPresetId, 'custom'>],
  ][];

  const applyPreset = (id: Exclude<CompressorPresetId, 'custom'>) => {
    const p = COMPRESSOR_PRESETS[id];
    onChangeCompressor(
      { enabled: true, preset: id, ...p.config },
      `${t('Compressor', 'Компрессор')}: ${p.label}`,
    );
  };

  return (
    <div className={styles.grid}>
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <div className={styles.titleGroup}>
            <h3 className={styles.title}>Dynamics Compressor</h3>
            <span className={styles.sub}>
              {t(
                'Parallel compression with Dry/Wet blend and Makeup Gain',
                'Параллельная компрессия с Dry/Wet и Makeup Gain',
              )}
            </span>
          </div>
          <Toggle
            checked={compressor.enabled}
            ariaLabel={t('Enable compressor', 'Включить компрессор')}
            onChange={(enabled) =>
              onChangeCompressor(
                { enabled },
                enabled
                  ? t('Compressor enabled', 'Компрессор вкл.')
                  : t('Compressor disabled', 'Компрессор выкл.'),
              )
            }
          />
        </div>

        <div
          className={styles.presets}
          role="group"
          aria-label={t('Compressor presets', 'Пресеты компрессора')}
        >
          {presetEntries.map(([id, item]) => (
            <button
              key={id}
              type="button"
              className={styles.chip}
              aria-pressed={compressor.preset === id}
              onClick={() => applyPreset(id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className={styles.compBody}>
          <div className={styles.curveBox} aria-label={t('Compression curve', 'Кривая компрессии')}>
            <svg viewBox="0 0 150 150" width="150" height="150">
              <line
                x1="5"
                y1="145"
                x2="145"
                y2="5"
                stroke="currentColor"
                strokeOpacity="0.16"
                strokeDasharray="3 3"
              />
              <path
                d={buildTransferPath(compressor)}
                fill="none"
                stroke={compressor.enabled ? 'var(--as-accent)' : 'currentColor'}
                strokeOpacity={compressor.enabled ? 1 : 0.35}
                strokeWidth="2.4"
              />
            </svg>
          </div>

          <div className={styles.sliders}>
            <SliderControl
              label="Threshold"
              value={compressor.threshold}
              min={-60}
              max={0}
              step={0.5}
              defaultValue={-18}
              disabled={!compressor.enabled}
              displayValue={formatDb(compressor.threshold)}
              onChange={(threshold) =>
                onChangeCompressor(
                  { threshold, preset: 'custom' },
                  'Compressor Threshold',
                  'comp-th',
                )
              }
            />
            <SliderControl
              label="Ratio"
              value={compressor.ratio}
              min={1}
              max={20}
              step={0.1}
              defaultValue={3}
              disabled={!compressor.enabled}
              displayValue={`${compressor.ratio.toFixed(1)}:1`}
              onChange={(ratio) =>
                onChangeCompressor({ ratio, preset: 'custom' }, 'Compressor Ratio', 'comp-rat')
              }
            />
            <SliderControl
              label="Attack"
              value={compressor.attack}
              min={0.5}
              max={200}
              step={0.5}
              defaultValue={12}
              disabled={!compressor.enabled}
              displayValue={`${compressor.attack.toFixed(1)} ms`}
              onChange={(attack) =>
                onChangeCompressor({ attack, preset: 'custom' }, 'Compressor Attack', 'comp-att')
              }
            />
            <SliderControl
              label="Release"
              value={compressor.release}
              min={20}
              max={1000}
              step={5}
              defaultValue={180}
              disabled={!compressor.enabled}
              displayValue={`${Math.round(compressor.release)} ms`}
              onChange={(release) =>
                onChangeCompressor({ release, preset: 'custom' }, 'Compressor Release', 'comp-rel')
              }
            />
            <SliderControl
              label="Knee"
              value={compressor.knee}
              min={0}
              max={40}
              step={1}
              defaultValue={14}
              disabled={!compressor.enabled}
              displayValue={`${Math.round(compressor.knee)} dB`}
              onChange={(knee) =>
                onChangeCompressor({ knee, preset: 'custom' }, 'Compressor Knee', 'comp-knee')
              }
            />
            <SliderControl
              label="Makeup Gain"
              value={compressor.makeupGain}
              min={-12}
              max={24}
              step={0.2}
              defaultValue={0}
              disabled={!compressor.enabled}
              displayValue={formatDb(compressor.makeupGain)}
              onChange={(makeupGain) =>
                onChangeCompressor({ makeupGain, preset: 'custom' }, 'Compressor Makeup', 'comp-mk')
              }
            />
            <SliderControl
              label="Dry / Wet"
              value={compressor.dryWet}
              min={0}
              max={100}
              step={1}
              defaultValue={100}
              disabled={!compressor.enabled}
              displayValue={`${Math.round(compressor.dryWet)}%`}
              onChange={(dryWet) =>
                onChangeCompressor({ dryWet, preset: 'custom' }, 'Compressor Dry/Wet', 'comp-dw')
              }
            />
          </div>
        </div>
      </section>

      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <div className={styles.titleGroup}>
            <h3 className={styles.title}>Brickwall Limiter</h3>
            <span className={styles.sub}>
              {t(
                '5 ms Lookahead AudioWorklet — prevents digital clipping',
                '5 ms Lookahead AudioWorklet — защита от клиппинга',
              )}
            </span>
          </div>
          <Toggle
            checked={limiter.enabled}
            ariaLabel={t('Enable Brickwall Limiter', 'Включить Brickwall Limiter')}
            onChange={(enabled) =>
              onChangeLimiter(
                { enabled },
                enabled
                  ? t('Limiter enabled', 'Limiter вкл.')
                  : t('Limiter disabled', 'Limiter выкл.'),
              )
            }
          />
        </div>

        <div className={styles.limSliders}>
          <SliderControl
            label="Output Ceiling"
            value={limiter.ceiling}
            min={-6}
            max={-0.1}
            step={0.1}
            defaultValue={-0.3}
            disabled={!limiter.enabled}
            displayValue={`${limiter.ceiling.toFixed(1)} dBFS`}
            onChange={(ceiling) => onChangeLimiter({ ceiling }, 'Limiter Ceiling', 'lim-ceil')}
          />
          <SliderControl
            label="Release"
            value={limiter.release}
            min={15}
            max={400}
            step={5}
            defaultValue={80}
            disabled={!limiter.enabled}
            displayValue={`${Math.round(limiter.release)} ms`}
            onChange={(release) => onChangeLimiter({ release }, 'Limiter Release', 'lim-rel')}
          />
        </div>

        <div className={styles.safeBadge}>
          {locale === 'ru' ? (
            <>
              True Lookahead Brickwall Limiter удерживает пики строго ниже{' '}
              <strong>{limiter.ceiling.toFixed(1)} dBFS</strong> даже при экстремальном Bass Boost.
            </>
          ) : (
            <>
              True Lookahead Brickwall Limiter holds peaks strictly below{' '}
              <strong>{limiter.ceiling.toFixed(1)} dBFS</strong> even under extreme Bass Boost.
            </>
          )}
        </div>
      </section>
    </div>
  );
}
