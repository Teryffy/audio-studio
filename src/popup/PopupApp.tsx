import { useRef, useState, type ChangeEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Circle,
  Download,
  Globe,
  Layers,
  Maximize2,
  Power,
  Radio,
  Save,
  Sliders,
  Sparkles,
  Square,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import brandSvg from '@/assets/brand.svg';
import { REVERB_SPACE_DEFAULTS } from '@/audio-engine/reverbIr';
import { SPATIAL_MODE_PRESETS } from '@/audio-engine/spatial';
import { AirPodsCard } from '@/components/AirPodsCard';
import { PopupEqCanvas } from '@/components/PopupEqCanvas';
import { SliderControl } from '@/components/SliderControl';
import { Toggle } from '@/components/Toggle';
import { AUTOEQ_PROFILES, findAutoEqProfile } from '@/dsp/autoeq';
import { COMPRESSOR_PRESETS, STEREO_MODE_WIDTH } from '@/dsp/presets';
import type { CompressorPresetId, EqBand, ReverbSpace, SpatialMode, StereoMode } from '@/dsp/types';
import { useAudioStudio } from '@/hooks/useAudioStudio';
import { siteDisplayName } from '@/services/siteMatcher';
import { createTranslator, type UiLocale } from '@/utils/i18n';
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

const REVERB_SPACES: readonly ReverbSpace[] = ['room', 'studio', 'plate', 'hall', 'concert'];
const SPATIAL_MODES: readonly SpatialMode[] = ['monitors', 'cinema', 'gaming', 'binaural'];

function formatCutoffHz(hz: number): string {
  return hz >= 1000 ? `${(hz / 1000).toFixed(1)} kHz` : `${Math.round(hz)} Hz`;
}

function downloadJson(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function formatBalance(val: number, locale: UiLocale): string {
  if (Math.abs(val) < 0.02) return locale === 'ru' ? 'Центр' : 'Center';
  return val < 0 ? `L ${Math.round(Math.abs(val) * 100)}%` : `R ${Math.round(val * 100)}%`;
}

export function PopupApp() {
  const studio = useAudioStudio();
  const [mixerOpen, setMixerOpen] = useState(false);
  const [fxOpen, setFxOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const locale: UiLocale = studio.studio.preferences.locale;
  const t = createTranslator(locale);

  const attached = Boolean(studio.tabInfo?.attached);
  const host = studio.tabInfo?.host ?? '';

  const updateBand = (id: string, patch: Partial<EqBand>, coalesceKey?: string) => {
    studio.updateDsp(
      (d) => ({
        ...d,
        bands: d.bands.map((b) => (b.id === id ? { ...b, ...patch } : b)),
      }),
      t('Popup EQ', 'EQ в панели'),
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
        studio.setError(
          err instanceof Error
            ? err.message
            : t('Failed to read settings file', 'Не удалось прочитать файл настроек'),
        );
      }
    })();
  };

  const openFullStudio = () => {
    const query = studio.selectedTabId !== null ? `?tabId=${studio.selectedTabId}` : '';
    void chrome.tabs.create({ url: chrome.runtime.getURL(`options/index.html${query}`) });
  };

  const fxActive =
    studio.dsp.spatial.enabled ||
    studio.dsp.reverb.enabled ||
    studio.dsp.pitch.enabled ||
    studio.dsp.delay.enabled ||
    Math.abs(studio.dsp.balance) >= 0.02;

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <div className={styles.brand}>
          <img src={brandSvg} alt="" className={styles.logo} />
          <div>
            <div className={styles.brandRow}>
              <span className={styles.brandTitle}>Pulse+</span>
              <span className={styles.ver}>v2.3.0</span>
            </div>
            <div className={styles.siteLabel}>
              {!studio.initialized
                ? t('Loading…', 'Загрузка…')
                : host
                  ? siteDisplayName(host)
                  : (studio.tabInfo?.title ?? t('No active tab', 'Нет активной вкладки'))}
            </div>
          </div>
        </div>

        {attached ? (
          <div className={styles.row}>
            <button
              type="button"
              className={`${styles.btn} ${studio.recording ? styles.btnRecLive : ''}`}
              title={
                studio.recording
                  ? t('Stop recording and save .webm', 'Остановить запись и скачать .webm')
                  : t('Record tab audio', 'Записать звук вкладки')
              }
              onClick={() => void studio.toggleRecording()}
            >
              {studio.recording ? (
                <Square size={11} fill="currentColor" />
              ) : (
                <Circle size={11} fill="currentColor" />
              )}
              {studio.recording ? t('Stop', 'Стоп') : 'REC'}
            </button>
            <button
              type="button"
              className={`${styles.btn} ${studio.dsp.bypassed ? '' : styles.btnActive}`}
              title={t('Toggle DSP (Bypass)', 'Вкл/Выкл DSP (Bypass)')}
              onClick={() =>
                studio.updateDsp(
                  (d) => ({ ...d, bypassed: !d.bypassed }),
                  studio.dsp.bypassed ? t('DSP enabled', 'DSP включён') : 'DSP Bypass',
                )
              }
            >
              <Power size={13} />
              {studio.dsp.bypassed ? 'Off' : 'On'}
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnDanger}`}
              disabled={studio.busy}
              title={t('Stop audio capture', 'Отключить захват звука')}
              onClick={() => void studio.detachTab()}
            >
              {t('Stop', 'Стоп')}
            </button>
          </div>
        ) : (
          <button
            type="button"
            className={`${styles.btn} ${styles.btnPrimary}`}
            disabled={!studio.initialized || studio.busy || studio.selectedTabId === null}
            onClick={() => void studio.attachTab()}
          >
            <Radio size={13} />
            {studio.initialized ? t('Connect', 'Подключить') : t('Loading…', 'Загрузка…')}
          </button>
        )}
      </header>

      {studio.error && <div className={styles.error}>{studio.error}</div>}
      {studio.notice && <div className={styles.notice}>{studio.notice}</div>}

      {/* Interactive Mini-EQ + Quick Presets + A/B Compare */}
      <div className={styles.card}>
        <PopupEqCanvas
          locale={locale}
          bands={studio.dsp.bands}
          eqEnabled={studio.dsp.eqEnabled && !studio.dsp.bypassed}
          active={attached && !studio.dsp.bypassed}
          metersRef={studio.metersRef}
          onChangeBand={updateBand}
        />

        <div
          className={styles.quickPills}
          role="group"
          aria-label={t('Quick presets', 'Быстрые пресеты')}
        >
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
            aria-label={t('All presets', 'Все пресеты')}
            onChange={(e) => void studio.selectPreset(e.target.value)}
          >
            {studio.allPresets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.source === 'ears' ? ' (Ears)' : ''}
              </option>
            ))}
          </select>

          {/* A / B Compare */}
          <div className={styles.abRow}>
            <div
              className={styles.abGroup}
              role="group"
              aria-label={t('A/B compare', 'Сравнение A/B')}
            >
              <button
                type="button"
                className={styles.abBtn}
                aria-pressed={studio.abSlot === 'A'}
                onClick={() => studio.switchAbSlot('A')}
              >
                A
              </button>
              <button
                type="button"
                className={styles.abBtn}
                aria-pressed={studio.abSlot === 'B'}
                onClick={() => studio.switchAbSlot('B')}
              >
                B
              </button>
            </div>
            <button
              type="button"
              className={styles.tinyIconBtn}
              title={t(
                `Copy ${studio.abSlot} → ${studio.abSlot === 'A' ? 'B' : 'A'}`,
                `Скопировать ${studio.abSlot} → ${studio.abSlot === 'A' ? 'B' : 'A'}`,
              )}
              onClick={studio.copyAbSlot}
              style={{ width: 'auto', padding: '0 6px', fontSize: 10, fontWeight: 700 }}
            >
              {studio.abSlot}→{studio.abSlot === 'A' ? 'B' : 'A'}
            </button>
          </div>

          {host && (
            <button
              type="button"
              className={styles.btn}
              title={t(`Bind preset to ${host}`, `Привязать пресет к ${host}`)}
              onClick={() => void studio.setSiteProfile(host, studio.activePresetId)}
            >
              <Globe size={13} />
            </button>
          )}
        </div>

        {/* AutoEQ Headphone Selector */}
        <div className={styles.row}>
          <Toggle
            checked={studio.dsp.autoeq.enabled}
            ariaLabel={t('Enable Headphone AutoEQ', 'Включить AutoEQ наушников')}
            onChange={(enabled) =>
              studio.updateDsp(
                (d) => ({ ...d, autoeq: { ...d.autoeq, enabled } }),
                enabled ? t('AutoEQ on', 'AutoEQ вкл.') : t('AutoEQ off', 'AutoEQ выкл.'),
              )
            }
          />
          <select
            className={styles.select}
            value={studio.dsp.autoeq.modelId}
            aria-label={t('AutoEQ headphone profile', 'Профиль наушников AutoEQ')}
            onChange={(e) => {
              const p = findAutoEqProfile(e.target.value);
              studio.updateDsp(
                (d) => ({ ...d, autoeq: { enabled: true, modelId: e.target.value } }),
                `AutoEQ: ${p?.name ?? e.target.value}`,
              );
            }}
          >
            {AUTOEQ_PROFILES.map((p) => (
              <option key={p.id} value={p.id}>
                AutoEQ: {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Tab Mixer (all audible & attached tabs) */}
      {studio.audibleTabs.length > 0 && (
        <div className={styles.card}>
          <button
            type="button"
            className={styles.sectionBtn}
            aria-expanded={mixerOpen}
            onClick={() => {
              setMixerOpen((v) => !v);
              void studio.refreshAudibleTabs();
            }}
          >
            <span className={styles.sectionTitle}>
              <Layers size={14} />
              {t('Tab Mixer', 'Микшер вкладок')}
              <span className={`${styles.badgePill} ${styles.badgePillLive}`}>
                {studio.audibleTabs.length}
              </span>
            </span>
            {mixerOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>

          {mixerOpen && (
            <div className={styles.mixerList}>
              {studio.audibleTabs.map((tab) => (
                <div
                  key={tab.tabId}
                  className={`${styles.mixerItem} ${tab.tabId === studio.selectedTabId ? styles.mixerItemActive : ''}`}
                >
                  <div className={styles.mixerTop}>
                    <button
                      type="button"
                      className={styles.mixerName}
                      title={t(
                        'Switch controls to this tab',
                        'Переключить управление на эту вкладку',
                      )}
                      onClick={() => studio.setSelectedTabId(tab.tabId)}
                    >
                      {siteDisplayName(tab.host)} · {tab.title}
                    </button>
                    <button
                      type="button"
                      className={styles.tinyIconBtn}
                      title={
                        tab.muted
                          ? t('Unmute tab', 'Включить звук')
                          : t('Mute tab', 'Заглушить вкладку')
                      }
                      onClick={() => void studio.setTabMute(tab.tabId, !tab.muted)}
                    >
                      {tab.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                    </button>
                  </div>
                  <div className={styles.mixerControls}>
                    {tab.attached ? (
                      <>
                        <input
                          type="range"
                          className={styles.mixerRange}
                          min={0}
                          max={300}
                          step={5}
                          value={tab.volumePct}
                          aria-label={`${t('Volume', 'Громкость')} ${tab.title}`}
                          onChange={(e) => studio.setTabVolume(tab.tabId, Number(e.target.value))}
                        />
                        <span className={styles.mixerPct}>{tab.volumePct}%</span>
                      </>
                    ) : (
                      <button
                        type="button"
                        className={styles.pill}
                        style={{ width: '100%' }}
                        onClick={() => void studio.attachTab(tab.tabId)}
                      >
                        {t(
                          'Connect DSP for volume gain (0–300%)',
                          'Подключить DSP для регулировки громкости (0–300%)',
                        )}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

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
              ariaLabel={t('Toggle compressor', 'Переключить компрессор')}
              onChange={(enabled) =>
                studio.updateDsp(
                  (d) => ({ ...d, compressor: { ...d.compressor, enabled } }),
                  enabled
                    ? t('Compressor on', 'Compressor вкл.')
                    : t('Compressor off', 'Compressor выкл.'),
                )
              }
            />
          </div>
          {studio.dsp.compressor.enabled && (
            <div
              className={styles.quickPills}
              role="group"
              aria-label={t('Compressor presets', 'Пресеты компрессора')}
            >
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

        {/* Stereo Width */}
        <div className={styles.toggleBlock}>
          <div className={styles.toggleRow}>
            <span>Stereo Width</span>
            <Toggle
              checked={studio.dsp.stereo.enabled}
              ariaLabel={t('Toggle stereo width', 'Переключить стереобазу')}
              onChange={(enabled) =>
                studio.updateDsp(
                  (d) => ({ ...d, stereo: { ...d.stereo, enabled } }),
                  enabled ? t('Stereo on', 'Stereo вкл.') : t('Stereo off', 'Stereo выкл.'),
                )
              }
            />
          </div>
          {studio.dsp.stereo.enabled && (
            <div
              className={styles.seg4}
              role="group"
              aria-label={t('Stereo width mode', 'Режим стереобазы')}
            >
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
            ariaLabel={t('Toggle limiter', 'Переключить лимитер')}
            onChange={(enabled) =>
              studio.updateDsp((d) => ({ ...d, limiter: { ...d.limiter, enabled } }), 'Limiter')
            }
          />
        </div>
      </div>

      {/* Collapsible Virtual 3D · Reverb · Pitch/Tempo · Delay · Balance L/R */}
      <div className={styles.card}>
        <button
          type="button"
          className={styles.sectionBtn}
          aria-expanded={fxOpen}
          onClick={() => setFxOpen((v) => !v)}
        >
          <span className={styles.sectionTitle}>
            <Sparkles size={14} />
            {t('3D Audio · Reverb · Pitch · Delay', '3D-звук · Реверб · Pitch · Delay')}
            <span className={`${styles.badgePill} ${fxActive ? styles.badgePillLive : ''}`}>
              {fxActive ? t('Active', 'Активно') : t('Adjust', 'Настроить')}
            </span>
          </span>
          {fxOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>

        {fxOpen && (
          <>
            <div className={styles.toggleBlock}>
              <div className={styles.toggleRow}>
                <span>{t('Virtual 3D Audio (HRTF)', 'Виртуальный 3D-звук (HRTF)')}</span>
                <Toggle
                  checked={studio.dsp.spatial.enabled}
                  ariaLabel={t('Enable Virtual 3D Audio', 'Включить виртуальный 3D-звук')}
                  onChange={(enabled) =>
                    studio.updateDsp(
                      (d) => ({ ...d, spatial: { ...d.spatial, enabled } }),
                      enabled
                        ? t('Virtual 3D on', 'Виртуальный 3D вкл.')
                        : t('Virtual 3D off', 'Виртуальный 3D выкл.'),
                    )
                  }
                />
              </div>
              {studio.dsp.spatial.enabled && (
                <>
                  <div className={styles.seg4}>
                    {SPATIAL_MODES.map((id) => {
                      const spec = SPATIAL_MODE_PRESETS[id];
                      return (
                        <button
                          key={id}
                          type="button"
                          className={styles.segBtn}
                          title={locale === 'ru' ? spec.descRu : spec.descEn}
                          aria-pressed={studio.dsp.spatial.mode === id}
                          onClick={() =>
                            studio.updateDsp(
                              (d) => ({
                                ...d,
                                spatial: {
                                  ...d.spatial,
                                  mode: id,
                                  intensity: spec.intensity,
                                  angleDeg: spec.angleDeg,
                                  distanceM: spec.distanceM,
                                  crossfeed: spec.crossfeed,
                                },
                              }),
                              `3D: ${locale === 'ru' ? spec.labelRu : spec.labelEn}`,
                            )
                          }
                        >
                          {locale === 'ru' ? spec.shortRu : spec.shortEn}
                        </button>
                      );
                    })}
                  </div>
                  <SliderControl
                    label={t('3D Depth (Wet)', 'Глубина 3D (Wet)')}
                    value={studio.dsp.spatial.intensity}
                    min={0}
                    max={100}
                    step={1}
                    defaultValue={70}
                    displayValue={`${Math.round(studio.dsp.spatial.intensity)}%`}
                    onChange={(intensity) =>
                      studio.updateDsp(
                        (d) => ({ ...d, spatial: { ...d.spatial, intensity } }),
                        '3D Depth',
                        'pop-sp-int',
                      )
                    }
                  />
                  <SliderControl
                    label={t('Crossfeed (Head Shadow)', 'Crossfeed (Тень головы)')}
                    value={studio.dsp.spatial.crossfeed}
                    min={0}
                    max={100}
                    step={1}
                    defaultValue={40}
                    displayValue={`${Math.round(studio.dsp.spatial.crossfeed)}%`}
                    onChange={(crossfeed) =>
                      studio.updateDsp(
                        (d) => ({ ...d, spatial: { ...d.spatial, crossfeed } }),
                        '3D Crossfeed',
                        'pop-sp-cf',
                      )
                    }
                  />
                </>
              )}
            </div>

            <div className={styles.toggleBlock}>
              <div className={styles.toggleRow}>
                <span>{t('3D Space (Reverb)', '3D-пространство (Reverb)')}</span>
                <Toggle
                  checked={studio.dsp.reverb.enabled}
                  ariaLabel={t('Enable Reverb', 'Включить 3D-комнату')}
                  onChange={(enabled) =>
                    studio.updateDsp(
                      (d) => ({ ...d, reverb: { ...d.reverb, enabled } }),
                      '3D Reverb',
                    )
                  }
                />
              </div>
              {studio.dsp.reverb.enabled && (
                <>
                  <div className={styles.seg5}>
                    {REVERB_SPACES.map((id) => {
                      const spec = REVERB_SPACE_DEFAULTS[id];
                      const label = locale === 'ru' ? spec.labelRu : spec.labelEn;
                      return (
                        <button
                          key={id}
                          type="button"
                          className={styles.segBtn}
                          aria-pressed={studio.dsp.reverb.space === id}
                          onClick={() =>
                            studio.updateDsp(
                              (d) => ({
                                ...d,
                                reverb: {
                                  ...d.reverb,
                                  space: id,
                                  decaySec: spec.decaySec,
                                  preDelayMs: spec.preDelayMs,
                                },
                              }),
                              `Reverb: ${label}`,
                            )
                          }
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  <SliderControl
                    label={t('Mix (Wet)', 'Глубина (Wet)')}
                    value={studio.dsp.reverb.wet}
                    min={0}
                    max={100}
                    step={1}
                    defaultValue={22}
                    displayValue={`${Math.round(studio.dsp.reverb.wet)}%`}
                    onChange={(wet) =>
                      studio.updateDsp(
                        (d) => ({ ...d, reverb: { ...d.reverb, wet } }),
                        'Reverb Wet',
                        'pop-rev',
                      )
                    }
                  />
                  <SliderControl
                    label={t('Low-Cut (Bass Trim)', 'Low-Cut (Срез баса)')}
                    value={studio.dsp.reverb.lowCutHz}
                    min={20}
                    max={1000}
                    step={10}
                    defaultValue={140}
                    displayValue={
                      studio.dsp.reverb.lowCutHz <= 20
                        ? t('Off', 'Выкл.')
                        : formatCutoffHz(studio.dsp.reverb.lowCutHz)
                    }
                    onChange={(lowCutHz) =>
                      studio.updateDsp(
                        (d) => ({ ...d, reverb: { ...d.reverb, lowCutHz } }),
                        'Reverb Low-Cut',
                        'pop-rev-lc',
                      )
                    }
                  />
                  <SliderControl
                    label="High-Cut (Damping)"
                    value={studio.dsp.reverb.highCutHz}
                    min={1500}
                    max={20000}
                    step={100}
                    defaultValue={9500}
                    displayValue={
                      studio.dsp.reverb.highCutHz >= 20000
                        ? t('Off', 'Выкл.')
                        : formatCutoffHz(studio.dsp.reverb.highCutHz)
                    }
                    onChange={(highCutHz) =>
                      studio.updateDsp(
                        (d) => ({ ...d, reverb: { ...d.reverb, highCutHz } }),
                        'Reverb High-Cut',
                        'pop-rev-hc',
                      )
                    }
                  />
                  <SliderControl
                    label="Pre-Delay"
                    value={studio.dsp.reverb.preDelayMs}
                    min={0}
                    max={120}
                    step={1}
                    defaultValue={12}
                    displayValue={`${Math.round(studio.dsp.reverb.preDelayMs)} ${t('ms', 'мс')}`}
                    onChange={(preDelayMs) =>
                      studio.updateDsp(
                        (d) => ({ ...d, reverb: { ...d.reverb, preDelayMs } }),
                        'Reverb Pre-Delay',
                        'pop-rev-pd',
                      )
                    }
                  />
                  <SliderControl
                    label={t('Decay (Tail)', 'Decay (Длина хвоста)')}
                    value={studio.dsp.reverb.decaySec}
                    min={0.3}
                    max={5.0}
                    step={0.1}
                    defaultValue={1.2}
                    displayValue={`${studio.dsp.reverb.decaySec.toFixed(1)} ${t('s', 'с')}`}
                    onChange={(decaySec) =>
                      studio.updateDsp(
                        (d) => ({ ...d, reverb: { ...d.reverb, decaySec } }),
                        'Reverb Decay',
                        'pop-rev-dec',
                      )
                    }
                  />
                </>
              )}
            </div>

            <div className={styles.toggleBlock}>
              <div className={styles.toggleRow}>
                <span>Pitch &amp; Tempo</span>
                <Toggle
                  checked={studio.dsp.pitch.enabled}
                  ariaLabel={t('Enable Pitch and Tempo', 'Включить Pitch и Tempo')}
                  onChange={(enabled) =>
                    studio.updateDsp(
                      (d) => ({ ...d, pitch: { ...d.pitch, enabled } }),
                      'Pitch/Tempo',
                    )
                  }
                />
              </div>
              {studio.dsp.pitch.enabled && (
                <>
                  <SliderControl
                    label={t('Pitch (Semitones)', 'Pitch (Тональность)')}
                    value={studio.dsp.pitch.semitones}
                    min={-12}
                    max={12}
                    step={0.5}
                    defaultValue={0}
                    displayValue={`${studio.dsp.pitch.semitones > 0 ? '+' : ''}${studio.dsp.pitch.semitones.toFixed(1)} st`}
                    onChange={(semitones) =>
                      studio.updateDsp(
                        (d) => ({ ...d, pitch: { ...d.pitch, semitones } }),
                        'Pitch',
                        'pop-pitch',
                      )
                    }
                  />
                  <SliderControl
                    label={t('Tempo (Speed)', 'Tempo (Скорость)')}
                    value={studio.dsp.pitch.tempo}
                    min={0.5}
                    max={2}
                    step={0.05}
                    defaultValue={1}
                    displayValue={`${studio.dsp.pitch.tempo.toFixed(2)}×`}
                    onChange={(tempo) =>
                      studio.updateDsp(
                        (d) => ({ ...d, pitch: { ...d.pitch, tempo } }),
                        'Tempo',
                        'pop-tempo',
                      )
                    }
                  />
                </>
              )}
            </div>

            <SliderControl
              label="Audio Delay (Lip-Sync)"
              value={studio.dsp.delay.enabled ? studio.dsp.delay.delayMs : 0}
              min={0}
              max={500}
              step={5}
              defaultValue={0}
              displayValue={`${studio.dsp.delay.enabled ? Math.round(studio.dsp.delay.delayMs) : 0} ${t('ms', 'мс')}`}
              onChange={(delayMs) =>
                studio.updateDsp(
                  (d) => ({ ...d, delay: { enabled: delayMs > 0, delayMs } }),
                  'Audio Delay',
                  'pop-delay',
                )
              }
            />

            <SliderControl
              label={t('L / R Balance', 'Баланс L / R')}
              value={studio.dsp.balance}
              min={-1}
              max={1}
              step={0.02}
              defaultValue={0}
              displayValue={formatBalance(studio.dsp.balance, locale)}
              onChange={(balance) =>
                studio.updateDsp((d) => ({ ...d, balance }), 'Stereo Balance', 'pop-bal')
              }
            />
          </>
        )}
      </div>

      {/* AirPods Pro 3 Native Control (collapsible dropdown above Save/File actions) */}
      <AirPodsCard locale={locale} />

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
          title={t(
            'Save current settings (auto-save is active)',
            'Сохранить текущие настройки (автосохранение активно)',
          )}
          onClick={() => void studio.saveCurrentNow()}
        >
          <Save size={13} />
          {t('Save', 'Сохранить')}
        </button>
        <button
          type="button"
          className={styles.btn}
          title={t(
            'Export all settings and presets to a .json file',
            'Сохранить все настройки и пресеты в файл .json',
          )}
          onClick={() => {
            void (async () => {
              const json = await studio.exportFullBackup();
              downloadJson(`pulse-plus-backup-${new Date().toISOString().slice(0, 10)}.json`, json);
            })();
          }}
        >
          <Download size={13} />
          {t('Export', 'В файл')}
        </button>
        <button
          type="button"
          className={styles.btn}
          title={t(
            'Import settings backup or Ears presets from .json',
            'Загрузить бэкап настроек или пресеты Ears из .json',
          )}
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={13} />
          {t('Import', 'Из файла')}
        </button>
      </div>

      <button
        type="button"
        className={`${styles.btn} ${styles.btnPrimary} ${styles.fullBtn}`}
        onClick={openFullStudio}
      >
        <Sliders size={14} />
        {t('Open Full Studio (32 Bands)', 'Открыть полную студию (32 полосы)')}
        <Maximize2 size={12} />
      </button>
    </div>
  );
}
