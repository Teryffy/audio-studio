import { useEffect, useRef, type RefObject } from 'react';
import { computeCombinedEqCurve, computeSingleBandCurve } from '@/dsp/biquadMath';
import type { EqBand, MeterSnapshot } from '@/dsp/types';
import {
  clamp,
  formatDb,
  formatFreq,
  freqToNorm,
  MAX_EQ_BANDS,
  MAX_GAIN_DB,
  MAX_Q,
  MIN_GAIN_DB,
  MIN_Q,
  normToFreq,
} from '@/utils/math';
import styles from './EqCanvas.module.css';

interface EqCanvasProps {
  bands: readonly EqBand[];
  eqEnabled: boolean;
  selectedBandId: string | null;
  metersRef: RefObject<MeterSnapshot | null>;
  onSelectBand: (id: string) => void;
  onChangeBand: (id: string, patch: Partial<EqBand>, coalesceKey?: string) => void;
  onAddBand: (frequency: number, gain: number) => void;
  onDeleteBand: (id: string) => void;
}

const FREQ_GRID = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_000];
const DB_GRID = [24, 18, 12, 6, 0, -6, -12, -18, -24];
const PAD_L = 42;
const PAD_R = 16;
const PAD_T = 18;
const PAD_B = 26;

const BAND_COLORS = ['#0a84ff', '#6366f1', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];

/**
 * Interactive 60 FPS Parametric EQ Canvas with live real-time FFT spectrum overlay.
 * - Drag nodes to tune frequency & gain
 * - Mouse wheel over node to adjust Q
 * - Double-click anywhere to insert a new band (up to 32)
 * - Right-click node to remove
 */
export function EqCanvas({
  bands,
  eqEnabled,
  selectedBandId,
  metersRef,
  onSelectBand,
  onChangeBand,
  onAddBand,
  onDeleteBand,
}: EqCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const draggingId = useRef<string | null>(null);
  const stateRef = useRef({ bands, eqEnabled, selectedBandId });
  useEffect(() => {
    stateRef.current = { bands, eqEnabled, selectedBandId };
  }, [bands, eqEnabled, selectedBandId]);

  const coordsFromBand = (freq: number, gain: number, w: number, h: number) => {
    const plotW = w - PAD_L - PAD_R;
    const plotH = h - PAD_T - PAD_B;
    const x = PAD_L + freqToNorm(freq) * plotW;
    const y =
      PAD_T +
      ((MAX_GAIN_DB - clamp(gain, MIN_GAIN_DB, MAX_GAIN_DB)) / (MAX_GAIN_DB - MIN_GAIN_DB)) * plotH;
    return { x, y };
  };

  const bandFromCoords = (x: number, y: number, w: number, h: number) => {
    const plotW = w - PAD_L - PAD_R;
    const plotH = h - PAD_T - PAD_B;
    const normX = clamp((x - PAD_L) / plotW, 0, 1);
    const normY = clamp((y - PAD_T) / plotH, 0, 1);
    return {
      frequency: Math.round(normToFreq(normX)),
      gain: Number((MAX_GAIN_DB - normY * (MAX_GAIN_DB - MIN_GAIN_DB)).toFixed(1)),
    };
  };

  // 60 FPS rendering loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const curvePoints = 220;
    const curveFreqs = Array.from({ length: curvePoints }, (_, i) =>
      normToFreq(i / (curvePoints - 1)),
    );

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(300, rect.width);
      const h = Math.max(180, rect.height);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const isDark =
        document.documentElement.dataset.theme === 'dark' ||
        (document.documentElement.dataset.theme !== 'light' &&
          window.matchMedia('(prefers-color-scheme: dark)').matches);

      const gridColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';
      const zeroColor = isDark ? 'rgba(255,255,255,0.22)' : 'rgba(15,23,42,0.2)';
      const labelColor = isDark ? 'rgba(255,255,255,0.46)' : 'rgba(15,23,42,0.48)';
      const plotW = w - PAD_L - PAD_R;
      const plotH = h - PAD_T - PAD_B;

      // Grid: frequencies
      ctx.font = '500 10px -apple-system, BlinkMacSystemFont, "SF Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (const f of FREQ_GRID) {
        const x = PAD_L + freqToNorm(f) * plotW;
        ctx.strokeStyle = gridColor;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, PAD_T);
        ctx.lineTo(x, PAD_T + plotH);
        ctx.stroke();
        ctx.fillStyle = labelColor;
        ctx.fillText(f >= 1000 ? `${f / 1000}k` : String(f), x, PAD_T + plotH + 6);
      }

      // Grid: dB
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (const db of DB_GRID) {
        const y = PAD_T + ((MAX_GAIN_DB - db) / (MAX_GAIN_DB - MIN_GAIN_DB)) * plotH;
        ctx.strokeStyle = db === 0 ? zeroColor : gridColor;
        ctx.lineWidth = db === 0 ? 1.25 : 1;
        ctx.beginPath();
        ctx.moveTo(PAD_L, y);
        ctx.lineTo(PAD_L + plotW, y);
        ctx.stroke();
        if (db % 12 === 0 || db === 0) {
          ctx.fillStyle = labelColor;
          ctx.fillText(`${db > 0 ? '+' : ''}${db}`, PAD_L - 7, y);
        }
      }

      // Live 60 FPS FFT Spectrum backdrop
      const meters = metersRef.current;
      if (meters && meters.fft.length > 0) {
        const fft = meters.fft;
        const grad = ctx.createLinearGradient(0, PAD_T, 0, PAD_T + plotH);
        grad.addColorStop(0, isDark ? 'rgba(56, 189, 248, 0.34)' : 'rgba(0, 122, 255, 0.24)');
        grad.addColorStop(1, 'rgba(99, 102, 241, 0.02)');

        ctx.beginPath();
        ctx.moveTo(PAD_L, PAD_T + plotH);
        for (let i = 0; i < fft.length; i++) {
          const x = PAD_L + (i / (fft.length - 1)) * plotW;
          const y = PAD_T + plotH - clamp(fft[i] ?? 0, 0, 1) * plotH * 0.92;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(PAD_L + plotW, PAD_T + plotH);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.45)' : 'rgba(0, 122, 255, 0.36)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      const { bands: curBands, eqEnabled: curEnabled, selectedBandId: selId } = stateRef.current;
      const zeroY = PAD_T + plotH / 2;

      // Selected band individual highlight curve
      const selectedBand = curBands.find((b) => b.id === selId);
      if (selectedBand && curEnabled) {
        const single = computeSingleBandCurve(selectedBand, curveFreqs);
        ctx.beginPath();
        ctx.moveTo(PAD_L, zeroY);
        for (let i = 0; i < curvePoints; i++) {
          const x = PAD_L + (i / (curvePoints - 1)) * plotW;
          const db = clamp(single[i] ?? 0, MIN_GAIN_DB, MAX_GAIN_DB);
          const y = PAD_T + ((MAX_GAIN_DB - db) / (MAX_GAIN_DB - MIN_GAIN_DB)) * plotH;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(PAD_L + plotW, zeroY);
        ctx.closePath();
        ctx.fillStyle = isDark ? 'rgba(10, 132, 255, 0.16)' : 'rgba(0, 122, 255, 0.12)';
        ctx.fill();
      }

      // Combined EQ frequency response curve
      const totalDb = curEnabled
        ? computeCombinedEqCurve(curBands, curveFreqs)
        : curveFreqs.map(() => 0);

      const lineGrad = ctx.createLinearGradient(PAD_L, 0, PAD_L + plotW, 0);
      lineGrad.addColorStop(0, '#0a84ff');
      lineGrad.addColorStop(0.5, '#6366f1');
      lineGrad.addColorStop(1, '#06b6d4');

      ctx.beginPath();
      for (let i = 0; i < curvePoints; i++) {
        const x = PAD_L + (i / (curvePoints - 1)) * plotW;
        const db = clamp(totalDb[i] ?? 0, MIN_GAIN_DB, MAX_GAIN_DB);
        const y = PAD_T + ((MAX_GAIN_DB - db) / (MAX_GAIN_DB - MIN_GAIN_DB)) * plotH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = curEnabled ? lineGrad : labelColor;
      ctx.lineWidth = 2.6;
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Draw interactive band nodes
      curBands.forEach((band, idx) => {
        const gainPos =
          band.type === 'lowpass' ||
          band.type === 'highpass' ||
          band.type === 'bandpass' ||
          band.type === 'notch'
            ? 0
            : band.gain;
        const { x, y } = coordsFromBand(band.frequency, gainPos, w, h);
        const isSel = band.id === selId;
        const color = BAND_COLORS[idx % BAND_COLORS.length]!;
        const r = isSel ? 11 : 8.5;

        if (isSel) {
          ctx.beginPath();
          ctx.arc(x, y, r + 5, 0, Math.PI * 2);
          ctx.fillStyle = `${color}33`;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = band.enabled ? color : labelColor;
        ctx.fill();
        ctx.lineWidth = isSel ? 2.2 : 1.5;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = '700 9.5px -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(idx + 1), x, y + 0.5);
      });

      ctx.restore();
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [metersRef]);

  const hitTestBand = (clientX: number, clientY: number): EqBand | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;

    for (let i = bands.length - 1; i >= 0; i--) {
      const b = bands[i]!;
      const gainPos =
        b.type === 'lowpass' || b.type === 'highpass' || b.type === 'bandpass' || b.type === 'notch'
          ? 0
          : b.gain;
      const pos = coordsFromBand(b.frequency, gainPos, rect.width, rect.height);
      if (Math.hypot(px - pos.x, py - pos.y) <= 15) return b;
    }
    return null;
  };

  const selectedBand = bands.find((b) => b.id === selectedBandId);

  return (
    <div className={styles.wrap}>
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const hit = hitTestBand(e.clientX, e.clientY);
          if (!hit) return;
          draggingId.current = hit.id;
          onSelectBand(hit.id);
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!draggingId.current || !canvasRef.current) return;
          const rect = canvasRef.current.getBoundingClientRect();
          const { frequency, gain } = bandFromCoords(
            e.clientX - rect.left,
            e.clientY - rect.top,
            rect.width,
            rect.height,
          );
          onChangeBand(draggingId.current, { frequency, gain }, `eq-drag-${draggingId.current}`);
        }}
        onPointerUp={() => {
          draggingId.current = null;
        }}
        onDoubleClick={(e) => {
          if (bands.length >= MAX_EQ_BANDS || !canvasRef.current) return;
          const hit = hitTestBand(e.clientX, e.clientY);
          if (hit) {
            onChangeBand(hit.id, { gain: 0 });
            return;
          }
          const rect = canvasRef.current.getBoundingClientRect();
          const { frequency, gain } = bandFromCoords(
            e.clientX - rect.left,
            e.clientY - rect.top,
            rect.width,
            rect.height,
          );
          onAddBand(frequency, gain);
        }}
        onContextMenu={(e) => {
          const hit = hitTestBand(e.clientX, e.clientY);
          if (!hit) return;
          e.preventDefault();
          onDeleteBand(hit.id);
        }}
        onWheel={(e) => {
          const hit = hitTestBand(e.clientX, e.clientY) ?? selectedBand;
          if (!hit) return;
          e.preventDefault();
          const factor = e.deltaY < 0 ? 1.12 : 0.89;
          const nextQ = Number(clamp(hit.q * factor, MIN_Q, MAX_Q).toFixed(2));
          onChangeBand(hit.id, { q: nextQ }, `eq-q-${hit.id}`);
        }}
      />
      {selectedBand && (
        <span className={styles.badge}>
          {formatFreq(selectedBand.frequency)} · {formatDb(selectedBand.gain)} · Q{' '}
          {selectedBand.q.toFixed(2)}
        </span>
      )}
      <span className={styles.hint}>
        Перетаскивайте точки · Колесо = Q · Двойной клик = добавить полосу ({bands.length}/
        {MAX_EQ_BANDS}) · ПКМ = удалить
      </span>
    </div>
  );
}
