import { useState } from 'react';
import {
  Activity,
  Circle,
  FolderKanban,
  Headphones,
  Monitor,
  Moon,
  Power,
  Radio,
  Redo2,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Square,
  Sun,
  Undo2,
} from 'lucide-react';
import brandSvg from '@/assets/brand.svg';
import { BandEditor } from '@/components/BandEditor';
import { CompressorPanel } from '@/components/CompressorPanel';
import { EnhancersPanel } from '@/components/EnhancersPanel';
import { EqCanvas } from '@/components/EqCanvas';
import { PresetsPanel } from '@/components/PresetsPanel';
import { SliderControl } from '@/components/SliderControl';
import { SpaceAndToolsPanel } from '@/components/SpaceAndToolsPanel';
import { Toggle } from '@/components/Toggle';
import { VisualizerCanvas } from '@/components/VisualizerCanvas';
import { createBand, createDefaultBands } from '@/dsp/presets';
import type { EqBand } from '@/dsp/types';
import { useAudioStudio } from '@/hooks/useAudioStudio';
import { siteDisplayName } from '@/services/siteMatcher';
import type { ThemeMode } from '@/storage/schema';
import { createTranslator, type UiLocale } from '@/utils/i18n';
import { formatDb, MAX_EQ_BANDS } from '@/utils/math';
import styles from './App.module.css';

type RackTab = 'dynamics' | 'enhancers' | 'space' | 'presets';

function parseQueryTabId(): number | undefined {
  const raw = new URLSearchParams(window.location.search).get('tabId');
  if (!raw) return undefined;
  const num = Number(raw);
  return Number.isInteger(num) && num >= 0 ? num : undefined;
}

export function App() {
  const studio = useAudioStudio(parseQueryTabId());
  const [selectedBandId, setSelectedBandId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<RackTab>('dynamics');

  const locale: UiLocale = studio.studio.preferences.locale;
  const t = createTranslator(locale);

  const effectiveBandId =
    selectedBandId && studio.dsp.bands.some((b) => b.id === selectedBandId)
      ? selectedBandId
      : (studio.dsp.bands[0]?.id ?? null);

  const attached = Boolean(studio.tabInfo?.attached);
  const host = studio.tabInfo?.host ?? '';

  const updateBand = (id: string, patch: Partial<EqBand>, coalesceKey?: string) => {
    studio.updateDsp(
      (d) => ({
        ...d,
        bands: d.bands.map((b) => (b.id === id ? { ...b, ...patch } : b)),
      }),
      t('EQ band change', 'Изменение полосы EQ'),
      coalesceKey,
    );
  };

  const addBand = (frequency = 1000, gain = 0) => {
    if (studio.dsp.bands.length >= MAX_EQ_BANDS) return;
    const band = createBand(frequency, gain, 1.2, 'bell');
    setSelectedBandId(band.id);
    studio.updateDsp(
      (d) => ({
        ...d,
        bands: [...d.bands, band].sort((a, b) => a.frequency - b.frequency),
      }),
      t(`Added band ${Math.round(frequency)} Hz`, `Добавлена полоса ${Math.round(frequency)} Hz`),
    );
  };

  const deleteBand = (id: string) => {
    if (studio.dsp.bands.length <= 1) return;
    studio.updateDsp(
      (d) => ({ ...d, bands: d.bands.filter((b) => b.id !== id) }),
      t('Deleted EQ band', 'Удалена полоса EQ'),
    );
  };

  const cycleTheme = () => {
    const order: ThemeMode[] = ['system', 'light', 'dark'];
    const idx = order.indexOf(studio.studio.preferences.theme);
    const next = order[(idx + 1) % order.length]!;
    void studio.updatePreferences({ theme: next });
  };

  return (
    <div className={styles.page}>
      <div className={styles.studio}>
        {/* Top Workstation Bar */}
        <header className={styles.topbar}>
          <div className={styles.brandGroup}>
            <img src={brandSvg} alt="" className={styles.logo} />
            <div>
              <h1 className={styles.title}>Pulse+</h1>
              <div className={styles.subtitle}>
                {attached
                  ? `${t('Connected', 'Подключено')}: ${siteDisplayName(host)} · ${studio.tabInfo?.title.slice(0, 42) ?? ''}`
                  : t(
                      'Open a tab playing audio and connect via the Pulse+ toolbar icon',
                      'Откройте вкладку со звуком и подключите через иконку Pulse+',
                    )}
              </div>
            </div>
          </div>

          <div className={styles.controls}>
            {studio.attachedTabs.length > 0 && (
              <select
                className={styles.select}
                value={studio.selectedTabId ?? ''}
                aria-label={t('Active audio tab', 'Активная аудиовкладка')}
                onChange={(e) => studio.setSelectedTabId(Number(e.target.value))}
              >
                {studio.attachedTabs.map((tab) => (
                  <option key={tab.tabId} value={tab.tabId}>
                    {siteDisplayName(tab.host)} — {tab.title.slice(0, 26)}
                  </option>
                ))}
              </select>
            )}

            <select
              className={styles.select}
              value={studio.activePresetId}
              aria-label={t('Select preset', 'Выбор пресета')}
              onChange={(e) => void studio.selectPreset(e.target.value)}
            >
              {studio.allPresets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.source === 'ears' ? ' (Ears)' : ''}
                </option>
              ))}
            </select>

            <button
              type="button"
              className={styles.btn}
              disabled={!studio.history.canUndo}
              title={t('Undo (Ctrl/Cmd + Z)', 'Отменить (Ctrl/Cmd + Z)')}
              onClick={studio.performUndo}
            >
              <Undo2 size={14} />
            </button>
            <button
              type="button"
              className={styles.btn}
              disabled={!studio.history.canRedo}
              title={t('Redo (Ctrl/Cmd + Shift + Z)', 'Повторить (Ctrl/Cmd + Shift + Z)')}
              onClick={studio.performRedo}
            >
              <Redo2 size={14} />
            </button>

            <button
              type="button"
              className={`${styles.btn} ${studio.abSlot === 'A' ? styles.btnPrimary : ''}`}
              title={t('Compare slot A', 'Слот сравнения A')}
              onClick={() => studio.switchAbSlot('A')}
            >
              A
            </button>
            <button
              type="button"
              className={`${styles.btn} ${studio.abSlot === 'B' ? styles.btnPrimary : ''}`}
              title={t('Compare slot B', 'Слот сравнения B')}
              onClick={() => studio.switchAbSlot('B')}
            >
              B
            </button>
            <button
              type="button"
              className={styles.btn}
              title={t(
                `Copy ${studio.abSlot} to ${studio.abSlot === 'A' ? 'B' : 'A'}`,
                `Скопировать ${studio.abSlot} в ${studio.abSlot === 'A' ? 'B' : 'A'}`,
              )}
              onClick={studio.copyAbSlot}
            >
              {studio.abSlot}→{studio.abSlot === 'A' ? 'B' : 'A'}
            </button>

            <button
              type="button"
              className={styles.btn}
              title={t('Save current settings', 'Сохранить текущие настройки')}
              onClick={() => void studio.saveCurrentNow()}
            >
              <Save size={14} />
              {t('Save', 'Сохранить')}
            </button>

            {/* EN / RU language switcher (Studio page only) */}
            <div className={styles.langSwitch} role="group" aria-label={t('Language', 'Язык')}>
              <button
                type="button"
                className={styles.langBtn}
                aria-pressed={locale === 'en'}
                onClick={() => void studio.updatePreferences({ locale: 'en' })}
              >
                EN
              </button>
              <button
                type="button"
                className={styles.langBtn}
                aria-pressed={locale === 'ru'}
                onClick={() => void studio.updatePreferences({ locale: 'ru' })}
              >
                RU
              </button>
            </div>

            <button
              type="button"
              className={styles.btn}
              title={`${t('Theme', 'Тема')}: ${studio.studio.preferences.theme}`}
              onClick={cycleTheme}
            >
              {studio.studio.preferences.theme === 'dark' ? (
                <Moon size={14} />
              ) : studio.studio.preferences.theme === 'light' ? (
                <Sun size={14} />
              ) : (
                <Monitor size={14} />
              )}
            </button>

            {attached ? (
              <>
                <button
                  type="button"
                  className={`${styles.btn} ${studio.recording ? styles.btnDanger : ''}`}
                  title={
                    studio.recording
                      ? t('Stop recording and save .webm', 'Остановить запись и сохранить .webm')
                      : t('Record processed tab audio', 'Записать обработанный звук вкладки')
                  }
                  onClick={() => void studio.toggleRecording()}
                >
                  {studio.recording ? (
                    <Square size={12} fill="currentColor" />
                  ) : (
                    <Circle size={12} fill="currentColor" />
                  )}
                  {studio.recording ? t('Stop REC', 'Стоп REC') : 'REC'}
                </button>
                <button
                  type="button"
                  className={`${styles.btn} ${studio.dsp.bypassed ? '' : styles.btnActive}`}
                  onClick={() =>
                    studio.updateDsp(
                      (d) => ({ ...d, bypassed: !d.bypassed }),
                      studio.dsp.bypassed ? t('DSP enabled', 'DSP включён') : 'DSP Bypass',
                    )
                  }
                >
                  <Power size={14} />
                  {studio.dsp.bypassed ? 'Bypass' : 'DSP ON'}
                </button>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnDanger}`}
                  disabled={studio.busy}
                  onClick={() => void studio.detachTab()}
                >
                  {t('Disconnect', 'Отключить')}
                </button>
              </>
            ) : (
              <button
                type="button"
                className={`${styles.btn} ${styles.btnPrimary}`}
                disabled={studio.busy || studio.selectedTabId === null}
                onClick={() => void studio.attachTab()}
              >
                <Radio size={14} />
                {t('Connect Tab', 'Подключить вкладку')}
              </button>
            )}
          </div>
        </header>

        {!attached && (
          <div className={`${styles.banner} ${styles.bannerInfo}`}>
            <span>
              {locale === 'ru' ? (
                <>
                  Чтобы обработать звук вкладки (YouTube, SoundCloud, Spotify, Twitch, Netflix),
                  нажмите на иконку <strong>Pulse+</strong> на панели браузера на нужной вкладке или
                  нажмите <span className={styles.kbd}>Alt + Shift + E</span>. Все настройки
                  сохраняются автоматически.
                </>
              ) : (
                <>
                  To process tab audio (YouTube, SoundCloud, Spotify, Twitch, Netflix), click the{' '}
                  <strong>Pulse+</strong> toolbar icon on that tab or press{' '}
                  <span className={styles.kbd}>Alt + Shift + E</span>. All changes auto-save.
                </>
              )}
            </span>
          </div>
        )}
        {studio.error && (
          <div className={`${styles.banner} ${styles.bannerErr}`}>{studio.error}</div>
        )}
        {studio.notice && (
          <div className={`${styles.banner} ${styles.bannerOk}`}>{studio.notice}</div>
        )}

        {/* Parametric EQ + Live 60 FPS FFT + Oscilloscope Stage */}
        <section className={styles.mainRack}>
          <div className={styles.rackHead}>
            <div className={styles.rackTitle}>
              <Sliders size={16} />
              <span>
                {t('Parametric Equalizer (up to 32 bands)', 'Parametric Equalizer (до 32 полос)')}
              </span>
              <Toggle
                checked={studio.dsp.eqEnabled}
                ariaLabel={t('Enable parametric equalizer', 'Включить параметрический эквалайзер')}
                onChange={(eqEnabled) =>
                  studio.updateDsp(
                    (d) => ({ ...d, eqEnabled }),
                    eqEnabled ? t('EQ enabled', 'EQ включён') : t('EQ disabled', 'EQ выключен'),
                  )
                }
              />
            </div>

            <div className={styles.gainStrip}>
              <div className={styles.gainItem}>
                <SliderControl
                  label="Preamp"
                  value={studio.dsp.preampDb}
                  min={-18}
                  max={18}
                  step={0.2}
                  defaultValue={0}
                  displayValue={formatDb(studio.dsp.preampDb)}
                  onChange={(preampDb) =>
                    studio.updateDsp((d) => ({ ...d, preampDb }), 'Preamp Gain', 'master-pre')
                  }
                />
              </div>
              <div className={styles.gainItem}>
                <SliderControl
                  label="Output"
                  value={studio.dsp.outputGainDb}
                  min={-18}
                  max={12}
                  step={0.2}
                  defaultValue={0}
                  displayValue={formatDb(studio.dsp.outputGainDb)}
                  onChange={(outputGainDb) =>
                    studio.updateDsp((d) => ({ ...d, outputGainDb }), 'Output Gain', 'master-out')
                  }
                />
              </div>
              <button
                type="button"
                className={styles.btn}
                title={t('Reset EQ curve to 0 dB', 'Сбросить кривую EQ в 0 дБ')}
                onClick={() =>
                  studio.updateDsp(
                    (d) => ({ ...d, bands: createDefaultBands() }),
                    t('Reset EQ', 'Сброс EQ'),
                  )
                }
              >
                <RotateCcw size={13} />
                {t('Reset EQ', 'Сброс EQ')}
              </button>
            </div>
          </div>

          <EqCanvas
            locale={locale}
            bands={studio.dsp.bands}
            eqEnabled={studio.dsp.eqEnabled && !studio.dsp.bypassed}
            active={attached && !studio.dsp.bypassed}
            selectedBandId={effectiveBandId}
            metersRef={studio.metersRef}
            onSelectBand={setSelectedBandId}
            onChangeBand={updateBand}
            onAddBand={addBand}
            onDeleteBand={deleteBand}
          />

          <BandEditor
            locale={locale}
            bands={studio.dsp.bands}
            selectedBandId={effectiveBandId}
            onSelect={setSelectedBandId}
            onChange={updateBand}
            onAdd={() => addBand(1000, 0)}
            onDelete={deleteBand}
          />

          <VisualizerCanvas
            metersRef={studio.metersRef}
            active={attached && !studio.dsp.bypassed}
          />
        </section>

        {/* Bottom DSP Modules Switcher */}
        <nav
          className={styles.tabBar}
          role="tablist"
          aria-label={t('DSP studio modules', 'Модули DSP-студии')}
        >
          <button
            type="button"
            role="tab"
            className={styles.tabBtn}
            aria-selected={activeTab === 'dynamics'}
            onClick={() => setActiveTab('dynamics')}
          >
            <Activity size={15} />
            Compressor &amp; Limiter
          </button>
          <button
            type="button"
            role="tab"
            className={styles.tabBtn}
            aria-selected={activeTab === 'enhancers'}
            onClick={() => setActiveTab('enhancers')}
          >
            <Sparkles size={15} />
            Bass, Voice, Stereo &amp; Loudness
          </button>
          <button
            type="button"
            role="tab"
            className={styles.tabBtn}
            aria-selected={activeTab === 'space'}
            onClick={() => setActiveTab('space')}
          >
            <Headphones size={15} />
            {t('AutoEQ, 3D, Reverb, Pitch & REC', 'AutoEQ, 3D, Реверб, Pitch и REC')}
          </button>
          <button
            type="button"
            role="tab"
            className={styles.tabBtn}
            aria-selected={activeTab === 'presets'}
            onClick={() => setActiveTab('presets')}
          >
            <FolderKanban size={15} />
            {t('Presets, Ears, Sites & Backup', 'Пресеты, Ears, Сайты и Бэкап')}
          </button>
        </nav>

        {activeTab === 'dynamics' && (
          <CompressorPanel
            locale={locale}
            compressor={studio.dsp.compressor}
            limiter={studio.dsp.limiter}
            onChangeCompressor={(patch, label, key) =>
              studio.updateDsp(
                (d) => ({ ...d, compressor: { ...d.compressor, ...patch } }),
                label,
                key,
              )
            }
            onChangeLimiter={(patch, label, key) =>
              studio.updateDsp((d) => ({ ...d, limiter: { ...d.limiter, ...patch } }), label, key)
            }
          />
        )}

        {activeTab === 'enhancers' && (
          <EnhancersPanel
            locale={locale}
            bass={studio.dsp.bass}
            voice={studio.dsp.voice}
            stereo={studio.dsp.stereo}
            loudness={studio.dsp.loudness}
            onChangeBass={(patch, label, key) =>
              studio.updateDsp((d) => ({ ...d, bass: { ...d.bass, ...patch } }), label, key)
            }
            onChangeVoice={(patch, label, key) =>
              studio.updateDsp((d) => ({ ...d, voice: { ...d.voice, ...patch } }), label, key)
            }
            onChangeStereo={(patch, label, key) =>
              studio.updateDsp((d) => ({ ...d, stereo: { ...d.stereo, ...patch } }), label, key)
            }
            onChangeLoudness={(patch, label, key) =>
              studio.updateDsp((d) => ({ ...d, loudness: { ...d.loudness, ...patch } }), label, key)
            }
          />
        )}

        {activeTab === 'space' && (
          <SpaceAndToolsPanel
            locale={locale}
            autoeq={studio.dsp.autoeq}
            reverb={studio.dsp.reverb}
            spatial={studio.dsp.spatial}
            pitch={studio.dsp.pitch}
            delay={studio.dsp.delay}
            balance={studio.dsp.balance}
            volumePct={studio.dsp.volumePct}
            nightSchedule={studio.studio.preferences.nightSchedule}
            recording={studio.recording}
            attached={attached}
            onChangeAutoEq={(patch, label) =>
              studio.updateDsp((d) => ({ ...d, autoeq: { ...d.autoeq, ...patch } }), label)
            }
            onChangeReverb={(patch, label, key) =>
              studio.updateDsp((d) => ({ ...d, reverb: { ...d.reverb, ...patch } }), label, key)
            }
            onChangeSpatial={(patch, label, key) =>
              studio.updateDsp((d) => ({ ...d, spatial: { ...d.spatial, ...patch } }), label, key)
            }
            onChangePitch={(patch, label, key) =>
              studio.updateDsp((d) => ({ ...d, pitch: { ...d.pitch, ...patch } }), label, key)
            }
            onChangeDelay={(patch, label, key) =>
              studio.updateDsp((d) => ({ ...d, delay: { ...d.delay, ...patch } }), label, key)
            }
            onChangeBalance={(balance) =>
              studio.updateDsp((d) => ({ ...d, balance }), 'Stereo Balance', 'bal-lr')
            }
            onChangeVolume={(volumePct) =>
              studio.updateDsp((d) => ({ ...d, volumePct }), 'Tab Volume', 'tab-vol')
            }
            onChangeNightSchedule={(patch) =>
              void studio.updatePreferences({
                nightSchedule: { ...studio.studio.preferences.nightSchedule, ...patch },
              })
            }
            onToggleRecording={() => void studio.toggleRecording()}
          />
        )}

        {activeTab === 'presets' && (
          <PresetsPanel
            locale={locale}
            presets={studio.allPresets}
            activePresetId={studio.activePresetId}
            currentHost={host}
            siteProfiles={studio.studio.siteProfiles}
            historyEntries={studio.history.entries}
            historyIndex={studio.history.index}
            onSelectPreset={(id) => void studio.selectPreset(id)}
            onSaveNew={studio.saveNewPreset}
            onRename={studio.renamePreset}
            onDelete={studio.deletePreset}
            onImportPresets={studio.importPresetsFromJson}
            onSetSiteProfile={studio.setSiteProfile}
            onRemoveSiteProfile={studio.removeSiteProfile}
            onJumpHistory={studio.jumpHistory}
            onExportFullBackup={studio.exportFullBackup}
            onImportFullBackup={studio.importFullBackup}
            onError={studio.setError}
          />
        )}

        <footer className={styles.footer}>
          <span>
            {t('Shortcuts', 'Горячие клавиши')}: <span className={styles.kbd}>Alt+Shift+E</span> —{' '}
            {t('Toggle DSP', 'DSP вкл/выкл')} · <span className={styles.kbd}>Alt+Shift+.</span> /{' '}
            <span className={styles.kbd}>Alt+Shift+,</span> —{' '}
            {t('Cycle presets', 'переключение пресетов')} ·{' '}
            <span className={styles.kbd}>Ctrl/Cmd+Z</span> — Undo/Redo
          </span>
          <span>Pulse+ v2.3.0 · Web Audio API + AudioWorklet</span>
        </footer>
      </div>
    </div>
  );
}
