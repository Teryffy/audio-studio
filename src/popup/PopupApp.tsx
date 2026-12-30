import { useEffect, useRef } from 'react';
import { Globe, Maximize2, Power, Radio, Sliders } from 'lucide-react';
import brandSvg from '@/assets/brand.svg';
import { SliderControl } from '@/components/SliderControl';
import { Toggle } from '@/components/Toggle';
import { useAudioStudio } from '@/hooks/useAudioStudio';
import { siteDisplayName } from '@/services/siteMatcher';
import { clamp, formatDb } from '@/utils/math';
import styles from './PopupApp.module.css';

export function PopupApp() {
  const studio = useAudioStudio();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const attached = Boolean(studio.tabInfo?.attached);
  const host = studio.tabInfo?.host ?? '';

  // Mini 60 FPS FFT bars inside popup
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(100, rect.width);
      const h = Math.max(40, rect.height);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const bins = studio.metersRef.current?.fft ?? [];
      const count = 36;
      const step = Math.max(1, Math.floor(bins.length / count));
      const barW = Math.max(2, (w - 14) / count - 2);
      const grad = ctx.createLinearGradient(0, h, 0, 6);
      grad.addColorStop(0, '#0a84ff');
      grad.addColorStop(1, '#38bdf8');
      ctx.fillStyle = grad;

      for (let i = 0; i < count; i++) {
        const val = attached && !studio.dsp.bypassed ? clamp(bins[i * step] ?? 0, 0, 1) : 0.04;
        const bh = Math.max(2, val * (h - 14));
        ctx.beginPath();
        ctx.roundRect(7 + i * (barW + 2), h - 6 - bh, barW, bh, 2);
        ctx.fill();
      }
      ctx.restore();
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [attached, studio.dsp.bypassed, studio.metersRef]);

  const openFullStudio = () => {
    const query = studio.selectedTabId !== null ? `?tabId=${studio.selectedTabId}` : '';
    void chrome.tabs.create({ url: chrome.runtime.getURL(`options/index.html${query}`) });
  };

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <div className={styles.brand}>
          <img src={brandSvg} alt="" className={styles.logo} />
          <div>
            <div className={styles.brandTitle}>Audio Studio</div>
            <div className={styles.siteLabel}>
              {host ? siteDisplayName(host) : (studio.tabInfo?.title ?? 'Нет активной вкладки')}
            </div>
          </div>
        </div>

        {attached ? (
          <div className={styles.row}>
            <button
              type="button"
              className={`${styles.btn} ${studio.dsp.bypassed ? '' : styles.btnActive}`}
              title="Вкл/Выкл DSP (Bypass)"
              onClick={() =>
                studio.updateDsp(
                  (d) => ({ ...d, bypassed: !d.bypassed }),
                  studio.dsp.bypassed ? 'DSP включён' : 'DSP Bypass',
                )
              }
            >
              <Power size={14} />
              {studio.dsp.bypassed ? 'Bypass' : 'Активен'}
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnDanger}`}
              disabled={studio.busy}
              title="Отключить захват звука"
              onClick={() => void studio.detachTab()}
            >
              Стоп
            </button>
          </div>
        ) : (
          <button
            type="button"
            className={`${styles.btn} ${styles.btnPrimary}`}
            disabled={studio.busy || studio.selectedTabId === null}
            onClick={() => void studio.attachTab()}
          >
            <Radio size={14} />
            Подключить DSP
          </button>
        )}
      </header>

      {studio.error && <div className={styles.error}>{studio.error}</div>}
      {studio.notice && <div className={styles.notice}>{studio.notice}</div>}

      <div className={styles.card}>
        <canvas ref={canvasRef} className={styles.miniCanvas} />

        <div className={styles.row}>
          <select
            className={styles.select}
            value={studio.activePresetId}
            aria-label="Активный пресет"
            onChange={(e) => void studio.selectPreset(e.target.value)}
          >
            {studio.allPresets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.source === 'ears' ? ' (Ears)' : ''}
              </option>
            ))}
          </select>

          {host && (
            <button
              type="button"
              className={styles.btn}
              title={`Сохранить выбранный пресет как профиль для ${host}`}
              onClick={() => void studio.setSiteProfile(host, studio.activePresetId)}
            >
              <Globe size={14} />
            </button>
          )}
        </div>
      </div>

      <div className={styles.card}>
        <div className={styles.sliders}>
          <SliderControl
            label="Preamp Gain"
            value={studio.dsp.preampDb}
            min={-18}
            max={18}
            step={0.5}
            defaultValue={0}
            displayValue={formatDb(studio.dsp.preampDb)}
            onChange={(preampDb) =>
              studio.updateDsp((d) => ({ ...d, preampDb }), 'Preamp', 'pop-pre')
            }
          />
          <SliderControl
            label="Bass Boost"
            value={studio.dsp.bass.enabled ? studio.dsp.bass.bass : 0}
            min={0}
            max={100}
            step={1}
            defaultValue={0}
            displayValue={`${studio.dsp.bass.enabled ? Math.round(studio.dsp.bass.bass) : 0}%`}
            onChange={(val) =>
              studio.updateDsp(
                (d) => ({
                  ...d,
                  bass: { ...d.bass, enabled: val > 0, bass: val, subBass: Math.round(val * 0.85) },
                }),
                'Quick Bass',
                'pop-bass',
              )
            }
          />
          <SliderControl
            label="Voice Clarity"
            value={studio.dsp.voice.enabled ? studio.dsp.voice.dialogueBoost : 0}
            min={0}
            max={100}
            step={1}
            defaultValue={0}
            displayValue={`${studio.dsp.voice.enabled ? Math.round(studio.dsp.voice.dialogueBoost) : 0}%`}
            onChange={(val) =>
              studio.updateDsp(
                (d) => ({
                  ...d,
                  voice: {
                    ...d.voice,
                    enabled: val > 0,
                    dialogueBoost: val,
                    presence: Math.round(val * 0.8),
                  },
                }),
                'Quick Voice',
                'pop-voice',
              )
            }
          />
        </div>

        <div className={styles.toggleRow}>
          <span>Compressor</span>
          <Toggle
            checked={studio.dsp.compressor.enabled}
            ariaLabel="Переключить компрессор"
            onChange={(enabled) =>
              studio.updateDsp(
                (d) => ({ ...d, compressor: { ...d.compressor, enabled } }),
                'Compressor',
              )
            }
          />
        </div>
        <div className={styles.toggleRow}>
          <span>Brickwall Limiter ({studio.dsp.limiter.ceiling.toFixed(1)} dBFS)</span>
          <Toggle
            checked={studio.dsp.limiter.enabled}
            ariaLabel="Переключить лимитер"
            onChange={(enabled) =>
              studio.updateDsp((d) => ({ ...d, limiter: { ...d.limiter, enabled } }), 'Limiter')
            }
          />
        </div>
      </div>

      <button
        type="button"
        className={`${styles.btn} ${styles.btnPrimary} ${styles.fullBtn}`}
        onClick={openFullStudio}
      >
        <Sliders size={15} />
        Открыть полную DSP-студию (32 полосы)
        <Maximize2 size={13} />
      </button>
    </div>
  );
}
