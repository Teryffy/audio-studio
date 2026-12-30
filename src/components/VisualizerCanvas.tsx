import { useEffect, useRef, type RefObject } from 'react';
import type { MeterSnapshot } from '@/dsp/types';
import { clamp, linearToDb } from '@/utils/math';
import styles from './VisualizerCanvas.module.css';

interface Props {
  metersRef: RefObject<MeterSnapshot | null>;
  active: boolean;
}

/**
 * Real-time 60 FPS FFT Spectrum Analyzer + Oscilloscope + Stereo Peak / GR / LUFS meters.
 */
export function VisualizerCanvas({ metersRef, active }: Props) {
  const fftCanvasRef = useRef<HTMLCanvasElement>(null);
  const scopeCanvasRef = useRef<HTMLCanvasElement>(null);
  const barLRef = useRef<HTMLDivElement>(null);
  const barRRef = useRef<HTMLDivElement>(null);
  const lufsRef = useRef<HTMLSpanElement>(null);
  const grRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let raf = 0;

    const draw = () => {
      const meters = metersRef.current;
      const dpr = window.devicePixelRatio || 1;

      // 1. FFT Spectrum Bars
      const fftCanvas = fftCanvasRef.current;
      if (fftCanvas) {
        const ctx = fftCanvas.getContext('2d');
        const rect = fftCanvas.getBoundingClientRect();
        const w = Math.max(120, rect.width);
        const h = Math.max(60, rect.height);
        if (fftCanvas.width !== Math.round(w * dpr) || fftCanvas.height !== Math.round(h * dpr)) {
          fftCanvas.width = Math.round(w * dpr);
          fftCanvas.height = Math.round(h * dpr);
        }
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.clearRect(0, 0, w, h);
          const bins = meters?.fft ?? [];
          const count = 48;
          const step = Math.max(1, Math.floor(bins.length / count));
          const barW = Math.max(2, (w - 16) / count - 2);
          const grad = ctx.createLinearGradient(0, h, 0, 8);
          grad.addColorStop(0, '#0a84ff');
          grad.addColorStop(0.65, '#6366f1');
          grad.addColorStop(1, '#38bdf8');
          ctx.fillStyle = grad;

          for (let i = 0; i < count; i++) {
            const val = active ? clamp(bins[i * step] ?? 0, 0, 1) : 0.03;
            const bh = Math.max(2, val * (h - 24));
            const x = 8 + i * (barW + 2);
            const y = h - 8 - bh;
            ctx.beginPath();
            ctx.roundRect(x, y, barW, bh, 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }

      // 2. Oscilloscope Waveform
      const scopeCanvas = scopeCanvasRef.current;
      if (scopeCanvas) {
        const ctx = scopeCanvas.getContext('2d');
        const rect = scopeCanvas.getBoundingClientRect();
        const w = Math.max(120, rect.width);
        const h = Math.max(60, rect.height);
        if (
          scopeCanvas.width !== Math.round(w * dpr) ||
          scopeCanvas.height !== Math.round(h * dpr)
        ) {
          scopeCanvas.width = Math.round(w * dpr);
          scopeCanvas.height = Math.round(h * dpr);
        }
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.clearRect(0, 0, w, h);

          // Center line
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, h / 2);
          ctx.lineTo(w, h / 2);
          ctx.stroke();

          const wave = meters?.waveform ?? [];
          ctx.beginPath();
          const len = Math.max(2, wave.length);
          for (let i = 0; i < len; i++) {
            const x = (i / (len - 1)) * w;
            const s = active ? clamp(wave[i] ?? 0, -1, 1) : 0;
            const y = h / 2 - s * (h * 0.42);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = '#30d158';
          ctx.lineWidth = 1.8;
          ctx.lineJoin = 'round';
          ctx.stroke();
          ctx.restore();
        }
      }

      // 3. Peak L/R, Gain Reduction, LUFS
      const pctL = active && meters ? clamp((linearToDb(meters.peakL) + 60) / 60, 0, 1) * 100 : 0;
      const pctR = active && meters ? clamp((linearToDb(meters.peakR) + 60) / 60, 0, 1) * 100 : 0;
      if (barLRef.current) barLRef.current.style.width = `${pctL.toFixed(1)}%`;
      if (barRRef.current) barRRef.current.style.width = `${pctR.toFixed(1)}%`;
      if (lufsRef.current) {
        const lufs =
          active && meters && meters.lufs > -59 ? `${meters.lufs.toFixed(1)} LUFS` : '— LUFS';
        lufsRef.current.textContent = lufs;
      }
      if (grRef.current) {
        const totalGr =
          active && meters ? Math.min(0, meters.compReductionDb + meters.limiterReductionDb) : 0;
        grRef.current.textContent = `${totalGr.toFixed(1)} dB`;
      }

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [metersRef, active]);

  return (
    <div className={styles.panel}>
      <div className={styles.box}>
        <canvas ref={fftCanvasRef} className={styles.canvas} />
        <span className={styles.tag}>FFT Analyzer · 60 FPS</span>
      </div>
      <div className={styles.box}>
        <canvas ref={scopeCanvasRef} className={styles.canvas} />
        <span className={styles.tag}>Oscilloscope</span>
      </div>
      <div className={styles.meters}>
        <div className={styles.meterRow}>
          <span>OUT L</span>
          <span className={styles.meterVal} ref={lufsRef}>
            — LUFS
          </span>
        </div>
        <div className={styles.barTrack}>
          <div className={styles.barFill} ref={barLRef} />
        </div>
        <div className={styles.meterRow}>
          <span>OUT R</span>
          <span className={styles.meterVal}>GR</span>
        </div>
        <div className={styles.barTrack}>
          <div className={styles.barFill} ref={barRRef} />
        </div>
        <div className={styles.meterRow}>
          <span>Dynamics GR</span>
          <span className={styles.meterVal} ref={grRef}>
            0.0 dB
          </span>
        </div>
      </div>
    </div>
  );
}
