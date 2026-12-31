import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { computeCombinedEqCurve } from '@/dsp/biquadMath';
import type { EqBand, MeterSnapshot } from '@/dsp/types';
import type { UiLocale } from '@/utils/i18n';
import {
  clamp,
  formatDb,
  formatFreq,
  freqToNorm,
  MAX_GAIN_DB,
  MIN_GAIN_DB,
  normToFreq,
} from '@/utils/math';
import styles from './PopupEqCanvas.module.css';

interface PopupEqCanvasProps {
  locale: UiLocale;
  bands: readonly EqBand[];
  eqEnabled: boolean;
  active: boolean;
  metersRef: RefObject<MeterSnapshot | null>;
  onChangeBand: (id: string, patch: Partial<EqBand>, coalesceKey?: string) => void;
}

const PAD_L = 10;
const PAD_R = 10;
const PAD_T = 16;
const PAD_B = 14;
const MAX_DRAG_HANDLES = 5;
const CURVE_POINTS = 120;
const CURVE_FREQS = Array.from({ length: CURVE_POINTS }, (_, i) =>
  normToFreq(i / (CURVE_POINTS - 1)),
);
const HANDLE_COLORS = ['#0a84ff', '#6366f1', '#06b6d4', '#10b981', '#f59e0b'];

function readDarkTheme(): boolean {
  const explicit = document.documentElement.dataset.theme;
  if (explicit === 'dark') return true;
  if (explicit === 'light') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/**
 * Picks up to 5 evenly-distributed bands from all bands (up to 32) so the user
 * sees the full 32-band response curve and can directly drag 3–5 key handles in the popup.
 */
function pickEditableBandIds(bands: readonly EqBand[]): Set<string> {
  if (bands.length <= MAX_DRAG_HANDLES) {
    return new Set(bands.map((b) => b.id));
  }
  const sorted = [...bands].sort((a, b) => a.frequency - b.frequency);
  const picked = new Set<string>();
  for (let i = 0; i < MAX_DRAG_HANDLES; i++) {
    const idx = Math.round((i * (sorted.length - 1)) / (MAX_DRAG_HANDLES - 1));
    const band = sorted[idx];
    if (band) picked.add(band.id);
  }
  return picked;
}

export function PopupEqCanvas({
  locale,
  bands,
  eqEnabled,
  active,
  metersRef,
  onChangeBand,
}: PopupEqCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const draggingId = useRef<string | null>(null);
  const sizeRef = useRef({ w: 372, h: 118, dpr: 1 });
  const darkRef = useRef(readDarkTheme());
  const [activeBandId, setActiveBandId] = useState<string | null>(null);

  const editableIds = useMemo(() => pickEditableBandIds(bands), [bands]);

  const editableBands = useMemo(
    () => bands.filter((b) => editableIds.has(b.id)).sort((a, b) => a.frequency - b.frequency),
    [bands, editableIds],
  );

  const combinedCurve = useMemo(
    () => (eqEnabled ? computeCombinedEqCurve(bands, CURVE_FREQS) : CURVE_FREQS.map(() => 0)),
    [bands, eqEnabled],
  );

  const stateRef = useRef({
    bands,
    editableBands,
    editableIds,
    eqEnabled,
    active,
    combinedCurve,
    activeBandId,
  });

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

  const renderFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { w, h, dpr } = sizeRef.current;
    const tw = Math.round(w * dpr);
    const th = Math.round(h * dpr);
    if (canvas.width !== tw || canvas.height !== th) {
      canvas.width = tw;
      canvas.height = th;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const isDark = darkRef.current;
    const gridColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';
    const zeroColor = isDark ? 'rgba(255,255,255,0.22)' : 'rgba(15,23,42,0.2)';
    const mutedDot = isDark ? 'rgba(255,255,255,0.42)' : 'rgba(15,23,42,0.34)';
    const plotW = w - PAD_L - PAD_R;
    const plotH = h - PAD_T - PAD_B;

    // Reference grid (100Hz, 1kHz, 10kHz & 0 dB line)
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    for (const f of [100, 1000, 10_000]) {
      const x = PAD_L + freqToNorm(f) * plotW;
      ctx.beginPath();
      ctx.moveTo(x, PAD_T);
      ctx.lineTo(x, PAD_T + plotH);
      ctx.stroke();
    }
    const zeroY = PAD_T + plotH / 2;
    ctx.strokeStyle = zeroColor;
    ctx.beginPath();
    ctx.moveTo(PAD_L, zeroY);
    ctx.lineTo(PAD_L + plotW, zeroY);
    ctx.stroke();

    const {
      bands: curBands,
      editableBands: curEditable,
      editableIds: curEditableIds,
      eqEnabled: curEnabled,
      active: isLive,
      combinedCurve: totalDb,
      activeBandId: selId,
    } = stateRef.current;

    // Live FFT backdrop
    const meters = isLive ? metersRef.current : null;
    if (meters && meters.fft.length > 0) {
      const fft = meters.fft;
      const grad = ctx.createLinearGradient(0, PAD_T, 0, PAD_T + plotH);
      grad.addColorStop(0, isDark ? 'rgba(56, 189, 248, 0.36)' : 'rgba(0, 122, 255, 0.25)');
      grad.addColorStop(1, 'rgba(99, 102, 241, 0.02)');

      ctx.beginPath();
      ctx.moveTo(PAD_L, PAD_T + plotH);
      for (let i = 0; i < fft.length; i++) {
        const x = PAD_L + (i / (fft.length - 1)) * plotW;
        const y = PAD_T + plotH - clamp(fft[i] ?? 0, 0, 1) * plotH * 0.9;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(PAD_L + plotW, PAD_T + plotH);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    }

    // Combined frequency response curve of ALL bands (up to 32)
    const lineGrad = ctx.createLinearGradient(PAD_L, 0, PAD_L + plotW, 0);
    lineGrad.addColorStop(0, '#0a84ff');
    lineGrad.addColorStop(0.5, '#6366f1');
    lineGrad.addColorStop(1, '#06b6d4');

    ctx.beginPath();
    for (let i = 0; i < CURVE_POINTS; i++) {
      const x = PAD_L + (i / (CURVE_POINTS - 1)) * plotW;
      const db = clamp(totalDb[i] ?? 0, MIN_GAIN_DB, MAX_GAIN_DB);
      const y = PAD_T + ((MAX_GAIN_DB - db) / (MAX_GAIN_DB - MIN_GAIN_DB)) * plotH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = curEnabled ? lineGrad : mutedDot;
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Subtle dots for all additional bands beyond the 5 quick handles (shows all up to 32)
    for (const band of curBands) {
      if (curEditableIds.has(band.id)) continue;
      const gainPos =
        band.type === 'lowpass' ||
        band.type === 'highpass' ||
        band.type === 'bandpass' ||
        band.type === 'notch'
          ? 0
          : band.gain;
      const { x, y } = coordsFromBand(band.frequency, gainPos, w, h);
      ctx.beginPath();
      ctx.arc(x, y, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = band.enabled ? mutedDot : gridColor;
      ctx.fill();
    }

    // 3–5 draggable interactive quick handles
    curEditable.forEach((band, idx) => {
      const gainPos =
        band.type === 'lowpass' ||
        band.type === 'highpass' ||
        band.type === 'bandpass' ||
        band.type === 'notch'
          ? 0
          : band.gain;
      const { x, y } = coordsFromBand(band.frequency, gainPos, w, h);
      const color = HANDLE_COLORS[idx % HANDLE_COLORS.length]!;
      const isSel = band.id === selId;
      const r = isSel ? 9.5 : 7.5;

      if (isSel) {
        ctx.beginPath();
        ctx.arc(x, y, r + 4, 0, Math.PI * 2);
        ctx.fillStyle = `${color}38`;
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = band.enabled && curEnabled ? color : mutedDot;
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 8.5px -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(idx + 1), x, y + 0.5);
    });

    ctx.restore();
  }, [metersRef]);

  useEffect(() => {
    stateRef.current = {
      bands,
      editableBands,
      editableIds,
      eqEnabled,
      active,
      combinedCurve,
      activeBandId,
    };
    renderFrame();
  }, [
    bands,
    editableBands,
    editableIds,
    eqEnabled,
    active,
    combinedCurve,
    activeBandId,
    renderFrame,
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const sync = (width: number, height: number) => {
      sizeRef.current = {
        w: Math.max(200, width),
        h: Math.max(96, height),
        dpr: Math.min(window.devicePixelRatio || 1, 2),
      };
      renderFrame();
    };
    const rect = canvas.getBoundingClientRect();
    sync(rect.width, rect.height);
    const ro = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box) sync(box.width, box.height);
    });
    ro.observe(canvas);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onTheme = () => {
      darkRef.current = readDarkTheme();
      renderFrame();
    };
    mq.addEventListener('change', onTheme);
    return () => {
      ro.disconnect();
      mq.removeEventListener('change', onTheme);
    };
  }, [renderFrame]);

  useEffect(() => {
    if (!active) {
      renderFrame();
      return;
    }
    let raf = 0;
    const loop = () => {
      renderFrame();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active, renderFrame]);

  const hitTestHandle = (clientX: number, clientY: number): EqBand | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;

    for (let i = editableBands.length - 1; i >= 0; i--) {
      const b = editableBands[i]!;
      const gainPos =
        b.type === 'lowpass' || b.type === 'highpass' || b.type === 'bandpass' || b.type === 'notch'
          ? 0
          : b.gain;
      const pos = coordsFromBand(b.frequency, gainPos, rect.width, rect.height);
      if (Math.hypot(px - pos.x, py - pos.y) <= 16) return b;
    }
    return null;
  };

  const activeBand = editableBands.find((b) => b.id === activeBandId);

  return (
    <div className={styles.wrap}>
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const hit = hitTestHandle(e.clientX, e.clientY);
          if (!hit) return;
          draggingId.current = hit.id;
          setActiveBandId(hit.id);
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
          onChangeBand(draggingId.current, { frequency, gain }, `pop-eq-${draggingId.current}`);
        }}
        onPointerUp={() => {
          draggingId.current = null;
        }}
        onDoubleClick={(e) => {
          const hit = hitTestHandle(e.clientX, e.clientY);
          if (!hit) return;
          onChangeBand(hit.id, { gain: 0 });
        }}
      />
      <span className={styles.badgeLeft}>
        {bands.length > editableBands.length
          ? locale === 'ru'
            ? `EQ · ${editableBands.length} из ${bands.length} полос`
            : `EQ · ${editableBands.length} of ${bands.length} bands`
          : locale === 'ru'
            ? `EQ · ${bands.length} полос`
            : `EQ · ${bands.length} bands`}
      </span>
      {activeBand && (
        <span className={styles.badgeRight}>
          {formatFreq(activeBand.frequency)} · {formatDb(activeBand.gain)}
        </span>
      )}
    </div>
  );
}
