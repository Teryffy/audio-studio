import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  Globe,
  Headphones,
  Maximize2,
  Power,
  Radio,
  Save,
  Sliders,
  Upload,
} from 'lucide-react';
import brandSvg from '@/assets/brand.svg';
import { PopupEqCanvas } from '@/components/PopupEqCanvas';
import { SliderControl } from '@/components/SliderControl';
import { Toggle } from '@/components/Toggle';
import { COMPRESSOR_PRESETS, STEREO_MODE_WIDTH } from '@/dsp/presets';
import type { AirPodsNoiseMode, CompressorPresetId, EqBand, StereoMode } from '@/dsp/types';
import { useAudioStudio } from '@/hooks/useAudioStudio';
import {
  detectAirPodsDevice,
  ensureMicPermissionForConversation,
  type DetectedAirPods,
} from '@/services/airpods';
import { siteDisplayName } from '@/services/siteMatcher';
import { formatDb } from '@/utils/math';
import styles from './PopupApp.module.css';

const QUICK_PRESETS = [
  { id: 'factory-hot', label: 'Hot' },
  { id: 'factory-stable', label: 'Stable' },
  { id: 'factory-flat', label: 'Flat' },
  { id: 'factory-bass-studio', label: 'Bass' },
  { id: 'factory-vocal-clarity', label: 'Vocal' },
] as const;

const POPUP_COMP_PRESETS: readonly Exclude<CompressorPresetId, 'custom'>[] = [
  'streaming',
  'music',
  'movies',
  'voice',
  'night',
];

const STEREO_MODES: readonly { id: StereoMode; label: string }[] = [
  { id: 'mono', label: 'Mono' },
  { id: 'normal', label: 'Normal' },
  { id: 'wide', label: 'Wide' },
  { id: 'ultra-wide', label: 'Ultra' },
];

const AIRPODS_NOISE_MODES: readonly { id: AirPodsNoiseMode; label: string }[] = [
  { id: 'off', label: 'Выкл.' },
  { id: 'transparency', label: 'Прозрачн.' },
  { id: 'adaptive', label: 'Адаптив.' },
  { id: 'anc', label: 'Шумопод.' },
];

function downloadJson(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function PopupApp() {
  const studio = useAudioStudio();
  const [airpodsOpen, setAirpodsOpen] = useState(false);
  const [airpodsInfo, setAirpodsInfo] = useState<DetectedAirPods>({ detected: false, label: null });
  const fileInputRef = useRef<HTMLInputElement>(null);

  const attached = Boolean(studio.tabInfo?.attached);
  const host = studio.tabInfo?.host ?? '';

  useEffect(() => {
    let active = true;
    void detectAirPodsDevice().then((res) => {
      if (active) setAirpodsInfo(res);
    });
    return () => {
      active = false;
    };
  }, []);

  const updateBand = (id: string, patch: Partial<EqBand>, coalesceKey?: string) => {
    studio.updateDsp(
      (d) => ({
        ...d,
        bands: d.bands.map((b) => (b.id === id ? { ...b, ...patch } : b)),
      }),
      'EQ в панели',
      coalesceKey,
    );
  };

  const applyCompressorPreset = (presetId: Exclude<CompressorPresetId, 'custom'>) => {
    const preset = COMPRESSOR_PRESETS[presetId];
    studio.updateDsp(
      (d) => ({
        ...d,
        compressor: {
          ...d.compressor,
          enabled: true,
          preset: presetId,
          ...preset.config,
        },
      }),
      `Compressor: ${preset.label}`,
    );
  };

  const setConversationAwareness = (enabled: boolean) => {
    if (enabled) {
      void (async () => {
        const granted = await ensureMicPermissionForConversation();
        studio.updateDsp(
          (d) => ({ ...d, airpods: { ...d.airpods, conversationAwareness: true } }),
          'Распознавание разговора: Вкл.',
        );
        if (!granted) {
          studio.setError(
            'Для автоприглушения при речи нужен доступ к микрофону (вы можете выдать его в настройках сайта/расширения).',
          );
        }
      })();
      return;
    }
    studio.updateDsp(
      (d) => ({ ...d, airpods: { ...d.airpods, conversationAwareness: false } }),
      'Распознавание разговора: Выкл.',
    );
  };

  const handleImportFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    void (async () => {
      try {
        const raw = await file.text();
        try {
          await studio.importFullBackup(raw);
        } catch {
          await studio.importPresetsFromJson(raw);
        }
      } catch (err) {
        studio.setError(err instanceof Error ? err.message : 'Не удалось прочитать файл настроек');
      }
    })();
  };

  const openFullStudio = () => {
    const query = studio.selectedTabId !== null ? `?tabId=${studio.selectedTabId}` : '';
    void chrome.tabs.create({ url: chrome.runtime.getURL(`options/index.html${query}`) });
  };

  const airpodsActive =
    studio.dsp.airpods.noiseMode !== 'off' || studio.dsp.airpods.conversationAwareness;

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <div className={styles.brand}>
          <img src={brandSvg} alt="" className={styles.logo} />
          <div>
            <div className={styles.brandRow}>
              <span className={styles.brandTitle}>Pulse+</span>
              <span className={styles.ver}>v1.4</span>
            </div>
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
              <Power size={13} />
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
            <Radio size={13} />
            Подключить
          </button>
        )}
      </header>

      {studio.error && <div className={styles.error}>{studio.error}</div>}
      {studio.notice && <div className={styles.notice}>{studio.notice}</div>}

      {/* Interactive Mini-EQ (shows all up to 32 bands, drag 3–5 handles) + Presets */}
      <div className={styles.card}>
        <PopupEqCanvas
          bands={studio.dsp.bands}
          eqEnabled={studio.dsp.eqEnabled && !studio.dsp.bypassed}
          active={attached && !studio.dsp.bypassed}
          metersRef={studio.metersRef}
          onChangeBand={updateBand}
        />

        <div className={styles.quickPills} role="group" aria-label="Быстрые пресеты">
          {QUICK_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={styles.pill}
              aria-pressed={studio.activePresetId === p.id}
              onClick={() => void studio.selectPreset(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className={styles.row}>
          <select
            className={styles.select}
            value={studio.activePresetId}
            aria-label="Все пресеты"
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
              title={`Привязать пресет к ${host}`}
              onClick={() => void studio.setSiteProfile(host, studio.activePresetId)}
            >
              <Globe size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Main DSP Quick Rack */}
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

        {/* Compressor with expandable 5 quick presets */}
        <div className={styles.toggleBlock}>
          <div className={styles.toggleRow}>
            <span>Compressor</span>
            <Toggle
              checked={studio.dsp.compressor.enabled}
              ariaLabel="Переключить компрессор"
              onChange={(enabled) =>
                studio.updateDsp(
                  (d) => ({ ...d, compressor: { ...d.compressor, enabled } }),
                  enabled ? 'Compressor вкл.' : 'Compressor выкл.',
                )
              }
            />
          </div>
          {studio.dsp.compressor.enabled && (
            <div className={styles.quickPills} role="group" aria-label="Пресеты компрессора">
              {POPUP_COMP_PRESETS.map((id) => (
                <button
                  key={id}
                  type="button"
                  className={styles.pill}
                  aria-pressed={studio.dsp.compressor.preset === id}
                  onClick={() => applyCompressorPreset(id)}
                >
                  {COMPRESSOR_PRESETS[id].label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Stereo Width quick segmented bar */}
        <div className={styles.toggleBlock}>
          <div className={styles.toggleRow}>
            <span>Stereo Width</span>
            <Toggle
              checked={studio.dsp.stereo.enabled}
              ariaLabel="Переключить стереобазу"
              onChange={(enabled) =>
                studio.updateDsp(
                  (d) => ({ ...d, stereo: { ...d.stereo, enabled } }),
                  enabled ? 'Stereo вкл.' : 'Stereo выкл.',
                )
              }
            />
          </div>
          {studio.dsp.stereo.enabled && (
            <div className={styles.seg4} role="group" aria-label="Режим стереобазы">
              {STEREO_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={styles.segBtn}
                  aria-pressed={studio.dsp.stereo.mode === m.id}
                  onClick={() =>
                    studio.updateDsp(
                      (d) => ({
                        ...d,
                        stereo: { enabled: true, mode: m.id, width: STEREO_MODE_WIDTH[m.id] },
                      }),
                      `Stereo: ${m.label}`,
                    )
                  }
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}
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

      {/* AirPods DSP Control (collapsible to stay super clean) */}
      <div className={styles.card}>
        <button
          type="button"
          className={styles.sectionBtn}
          aria-expanded={airpodsOpen}
          onClick={() => setAirpodsOpen((v) => !v)}
        >
          <span className={styles.sectionTitle}>
            <Headphones size={14} />
            AirPods DSP
            <span
              className={`${styles.airpodsPill} ${airpodsInfo.detected || airpodsActive ? styles.airpodsPillLive : ''}`}
            >
              {airpodsInfo.label ?? (airpodsActive ? 'Активен' : 'Настроить')}
            </span>
          </span>
          {airpodsOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>

        {airpodsOpen && (
          <>
            <div className={styles.toggleBlock}>
              <span className={styles.subLabel}>Управление шумом</span>
              <div className={styles.seg4} role="group" aria-label="Управление шумом AirPods">
                {AIRPODS_NOISE_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={styles.segBtn}
                    aria-pressed={studio.dsp.airpods.noiseMode === m.id}
                    onClick={() =>
                      studio.updateDsp(
                        (d) => ({ ...d, airpods: { ...d.airpods, noiseMode: m.id } }),
                        `AirPods: ${m.label}`,
                      )
                    }
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.toggleBlock}>
              <span className={styles.subLabel}>Распознавание разговора</span>
              <div className={styles.seg2} role="group" aria-label="Распознавание разговора">
                <button
                  type="button"
                  className={styles.segBtn}
                  aria-pressed={!studio.dsp.airpods.conversationAwareness}
                  onClick={() => setConversationAwareness(false)}
                >
                  Выкл.
                </button>
                <button
                  type="button"
                  className={styles.segBtn}
                  aria-pressed={studio.dsp.airpods.conversationAwareness}
                  onClick={() => setConversationAwareness(true)}
                >
                  Вкл.
                </button>
              </div>
            </div>

            <p className={styles.tinyNote}>
              Режим шумоподавления в браузере настраивает акустический DSP-профиль, а распознавание
              разговора приглушает звук при вашей речи (через микрофон). Аппаратный чип Bluetooth
              ANC AirPods доступен только из Пункта управления macOS.
            </p>
          </>
        )}
      </div>

      {/* Persistence + File Save/Load */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={handleImportFile}
      />
      <div className={styles.footerGrid}>
        <button
          type="button"
          className={styles.btn}
          title="Сохранить текущие настройки (автосохранение тоже включено)"
          onClick={() => void studio.saveCurrentNow()}
        >
          <Save size={13} />
          Сохранить
        </button>
        <button
          type="button"
          className={styles.btn}
          title="Сохранить все настройки и пресеты в файл .json"
          onClick={() => {
            void (async () => {
              const json = await studio.exportFullBackup();
              downloadJson(`pulse-plus-backup-${new Date().toISOString().slice(0, 10)}.json`, json);
            })();
          }}
        >
          <Download size={13} />В файл
        </button>
        <button
          type="button"
          className={styles.btn}
          title="Загрузить бэкап настроек или пресеты Ears из .json"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={13} />
          Из файла
        </button>
      </div>

      <button
        type="button"
        className={`${styles.btn} ${styles.btnPrimary} ${styles.fullBtn}`}
        onClick={openFullStudio}
      >
        <Sliders size={14} />
        Открыть полную студию (32 полосы)
        <Maximize2 size={12} />
      </button>
    </div>
  );
}
