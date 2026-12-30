import type { CSSProperties } from 'react';
import styles from './SliderControl.module.css';

export interface SliderControlProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  displayValue: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}

export function SliderControl({
  label,
  value,
  min,
  max,
  step = 0.1,
  defaultValue,
  displayValue,
  disabled = false,
  onChange,
}: SliderControlProps) {
  const pct = ((value - min) / Math.max(1e-6, max - min)) * 100;
  return (
    <div className={styles.row}>
      <div className={styles.head}>
        <span className={styles.label}>{label}</span>
        <span className={styles.value}>{displayValue}</span>
      </div>
      <input
        type="range"
        className={styles.range}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={label}
        title={defaultValue !== undefined ? 'Двойной клик — сброс' : undefined}
        style={{ '--as-pct': `${pct}%` } as CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
        onDoubleClick={() => {
          if (defaultValue !== undefined && !disabled) onChange(defaultValue);
        }}
      />
    </div>
  );
}
