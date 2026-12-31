import { Plus, Power, Trash2 } from 'lucide-react';
import type { EqBand, EqFilterType } from '@/dsp/types';
import { createTranslator, type UiLocale } from '@/utils/i18n';
import {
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
import { SliderControl } from './SliderControl';
import styles from './BandEditor.module.css';

interface Props {
  locale: UiLocale;
  bands: readonly EqBand[];
  selectedBandId: string | null;
  onSelect: (id: string) => void;
  onChange: (id: string, patch: Partial<EqBand>, coalesceKey?: string) => void;
  onAdd: () => void;
  onDelete: (id: string) => void;
}

const FILTER_TYPES: readonly { value: EqFilterType; label: string }[] = [
  { value: 'bell', label: 'Bell' },
  { value: 'peaking', label: 'Peaking' },
  { value: 'lowshelf', label: 'Low Shelf' },
  { value: 'highshelf', label: 'High Shelf' },
  { value: 'lowpass', label: 'Low Pass' },
  { value: 'highpass', label: 'High Pass' },
  { value: 'bandpass', label: 'Band Pass' },
  { value: 'notch', label: 'Notch' },
];

export function BandEditor({
  locale,
  bands,
  selectedBandId,
  onSelect,
  onChange,
  onAdd,
  onDelete,
}: Props) {
  const t = createTranslator(locale);
  const selected = bands.find((b) => b.id === selectedBandId) ?? bands[0] ?? null;
  const gainDisabled =
    selected !== null &&
    (selected.type === 'lowpass' ||
      selected.type === 'highpass' ||
      selected.type === 'bandpass' ||
      selected.type === 'notch');

  return (
    <div className={styles.panel}>
      <div
        className={styles.tabs}
        role="tablist"
        aria-label={t('Parametric equalizer bands', 'Полосы параметрического эквалайзера')}
      >
        {bands.map((band, idx) => (
          <button
            key={band.id}
            type="button"
            role="tab"
            aria-selected={selected?.id === band.id}
            className={`${styles.bandTab} ${!band.enabled ? styles.bandTabMuted : ''}`}
            onClick={() => onSelect(band.id)}
          >
            <span>#{idx + 1}</span>
            <span>{formatFreq(band.frequency)}</span>
          </button>
        ))}
        <button
          type="button"
          className={styles.addBtn}
          disabled={bands.length >= MAX_EQ_BANDS}
          onClick={onAdd}
        >
          <Plus size={14} />
          {t('Band', 'Полоса')} ({bands.length}/{MAX_EQ_BANDS})
        </button>
      </div>

      {selected && (
        <div className={styles.editor}>
          <select
            className={styles.select}
            value={selected.type}
            aria-label={t('Band filter type', 'Тип фильтра полосы')}
            onChange={(e) => onChange(selected.id, { type: e.target.value as EqFilterType })}
          >
            {FILTER_TYPES.map((ft) => (
              <option key={ft.value} value={ft.value}>
                {ft.label}
              </option>
            ))}
          </select>

          <SliderControl
            label={t('Frequency', 'Частота')}
            value={freqToNorm(selected.frequency)}
            min={0}
            max={1}
            step={0.002}
            defaultValue={freqToNorm(1000)}
            displayValue={formatFreq(selected.frequency)}
            onChange={(norm) =>
              onChange(
                selected.id,
                { frequency: Math.round(normToFreq(norm)) },
                `band-freq-${selected.id}`,
              )
            }
          />

          <SliderControl
            label="Gain"
            value={selected.gain}
            min={MIN_GAIN_DB}
            max={MAX_GAIN_DB}
            step={0.1}
            defaultValue={0}
            disabled={gainDisabled}
            displayValue={gainDisabled ? 'N/A' : formatDb(selected.gain)}
            onChange={(gain) => onChange(selected.id, { gain }, `band-gain-${selected.id}`)}
          />

          <SliderControl
            label={t('Q (Width)', 'Q (Ширина)')}
            value={selected.q}
            min={MIN_Q}
            max={MAX_Q}
            step={0.05}
            defaultValue={1.1}
            displayValue={selected.q.toFixed(2)}
            onChange={(q) => onChange(selected.id, { q }, `band-q-${selected.id}`)}
          />

          <div className={styles.actions}>
            <button
              type="button"
              className={`${styles.iconBtn} ${selected.enabled ? '' : styles.bandTabMuted}`}
              title={
                selected.enabled
                  ? t('Disable band', 'Отключить полосу')
                  : t('Enable band', 'Включить полосу')
              }
              onClick={() => onChange(selected.id, { enabled: !selected.enabled })}
            >
              <Power size={14} />
            </button>
            <button
              type="button"
              className={`${styles.iconBtn} ${selected.solo ? styles.iconBtnActive : ''}`}
              title={t('Solo — listen only to this band', 'Solo — слушать только эту полосу')}
              onClick={() => onChange(selected.id, { solo: !selected.solo })}
            >
              S
            </button>
            <button
              type="button"
              className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
              title={t('Delete band', 'Удалить полосу')}
              disabled={bands.length <= 1}
              onClick={() => onDelete(selected.id)}
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
