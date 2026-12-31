import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type { MeterSnapshot } from '@/dsp/types';
import { clamp, linearToDb } from '@/utils/math';
import styles from './VisualizerCanvas.module.css';

interface Props {
  metersRef: RefObject<MeterSnapshot | null>;
  active: boolean;
}

/**
 * Real-time 60 FPS FFT Spectrum Analyzer + Oscilloscope + Stereo Peak / GR / LUFS meters.
 * Uses ResizeObserver + GPU scaleX meter bars and suspends rAF cleanly when detached.
 */
export function VisualizerCanvas({ metersRef, active }: Props) {
  const fftCanvasRef = useRef<HTMLCanvasElement>(null);
  const scopeCanvasRef = useRef<HTMLCanvasElement>(null);
  const fftSizeRef = useRef({ w: 320, h: 112, dpr: 1 });
  const scopeSizeRef = useRef({ w: 320, h: 112, dpr: 1 });
  const barLRef = useRef<HTMLDivElement>(null);
  const barRRef = useRef<HTMLDivElement>(null);
  const lufsRef = useRef<HTMLSpanElement>(null);
  const grRef = useRef<HTMLSpanElement>(null);

  const drawFrame = useCallback(
    (isLive: boolean) => {
      const meters = isLive ? metersRef.current : null;

      // 1. FFT Spectrum Bars
      const fftCanvas = fftCanvasRef.current;
      if (fftCanvas) {
        const ctx = fftCanvas.getContext('2d');
        const { w, h, dpr } = fftSizeRef.current;
        const tw = Math.round(w * dpr);
        const th = Math.round(h * dpr);
        if (fftCanvas.width !== tw || fftCanvas.height !== th) {
          fftCanvas.width = tw;
          fftCanvas.height = th;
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
            const val = isLive ? clamp(bins[i * step] ?? 0, 0, 1) : 0.03;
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
        const { w, h, dpr } = scopeSizeRef.current;
        const tw = Math.round(w * dpr);
        const th = Math.round(h * dpr);
        if (scopeCanvas.width !== tw || scopeCanvas.height !== th) {
          scopeCanvas.width = tw;
          scopeCanvas.height = th;
        }
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.clearRect(0, 0, w, h);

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
            const s = isLive ? clamp(wave[i] ?? 0, -1, 1) : 0;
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

      // 3. Peak L/R (GPU scaleX), Gain Reduction, LUFS
      const ratioL = isLive && meters ? clamp((linearToDb(meters.peakL) + 60) / 60, 0, 1) : 0;
      const ratioR = isLive && meters ? clamp((linearToDb(meters.peakR) + 60) / 60, 0, 1) : 0;
      if (barLRef.current) barLRef.current.style.transform = `scaleX(${ratioL.toFixed(3)})`;
      if (barRRef.current) barRRef.current.style.transform = `scaleX(${ratioR.toFixed(3)})`;
      if (lufsRef.current) {
        const lufs =
          isLive && meters && meters.lufs > -59 ? `${meters.lufs.toFixed(1)} LUFS` : '— LUFS';
        lufsRef.current.textContent = lufs;
      }
      if (grRef.current) {
        const totalGr =
          isLive && meters ? Math.min(0, meters.compReductionDb + meters.limiterReductionDb) : 0;
        grRef.current.textContent = `${totalGr.toFixed(1)} dB`;
      }
    },
    [metersRef],
  );

  useEffect(() => {
    const fftEl = fftCanvasRef.current;
    const scopeEl = scopeCanvasRef.current;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const sync = () => {
      if (fftEl) {
        const r = fftEl.getBoundingClientRect();
        fftSizeRef.current = { w: Math.max(120, r.width), h: Math.max(60, r.height), dpr };
      }
      if (scopeEl) {
        const r = scopeEl.getBoundingClientRect();
        scopeSizeRef.current = { w: Math.max(120, r.width), h: Math.max(60, r.height), dpr };
      }
      drawFrame(active);
    };
    sync();

    const ro = new ResizeObserver(sync);
    if (fftEl) ro.observe(fftEl);
    if (scopeEl) ro.observe(scopeEl);
    return () => ro.disconnect();
  }, [active, drawFrame]);

  useEffect(() => {
    if (!active) {
      drawFrame(false);
      return;
    }
    let raf = 0;
    const loop = () => {
      drawFrame(true);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active, drawFrame]);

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
