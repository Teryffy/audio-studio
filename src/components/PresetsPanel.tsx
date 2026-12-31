import { useRef, useState, type ChangeEvent } from 'react';
import { Download, Globe, Pencil, Plus, Save, Trash2, Upload } from 'lucide-react';
import {
  exportPresetsAsEarsJson,
  exportPresetsAsStudioJson,
  isStrictlyEarsCompatible,
} from '@/dsp/earsCompat';
import type { AudioPreset, SiteProfile } from '@/dsp/types';
import type { HistoryEntry } from '@/hooks/useUndoRedo';
import { FEATURED_SITES } from '@/services/siteMatcher';
import { createTranslator, type UiLocale } from '@/utils/i18n';
import styles from './PresetsPanel.module.css';

interface Props {
  locale: UiLocale;
  presets: readonly AudioPreset[];
  activePresetId: string;
  currentHost: string;
  siteProfiles: Record<string, SiteProfile>;
  historyEntries: readonly HistoryEntry<unknown>[];
  historyIndex: number;
  onSelectPreset: (id: string) => void;
  onSaveNew: (name: string) => Promise<void>;
  onRename: (id: string, newName: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onImportPresets: (rawJson: string) => Promise<unknown>;
  onSetSiteProfile: (host: string, presetId: string) => Promise<void>;
  onRemoveSiteProfile: (host: string) => Promise<void>;
  onJumpHistory: (idx: number) => void;
  onExportFullBackup: () => Promise<string>;
  onImportFullBackup: (rawJson: string) => Promise<void>;
  onError: (msg: string) => void;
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

export function PresetsPanel({
  locale,
  presets,
  activePresetId,
  currentHost,
  siteProfiles,
  historyEntries,
  historyIndex,
  onSelectPreset,
  onSaveNew,
  onRename,
  onDelete,
  onImportPresets,
  onSetSiteProfile,
  onRemoveSiteProfile,
  onJumpHistory,
  onExportFullBackup,
  onImportFullBackup,
  onError,
}: Props) {
  const t = createTranslator(locale);
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [siteHost, setSiteHost] = useState(currentHost || 'youtube.com');
  const [sitePresetId, setSitePresetId] = useState(activePresetId);
  const presetFileRef = useRef<HTMLInputElement>(null);
  const backupFileRef = useRef<HTMLInputElement>(null);

  const customPresets = presets.filter((p) => !p.builtIn);
  const activePreset = presets.find((p) => p.id === activePresetId);

  const handleImportPresetFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    void (async () => {
      try {
        await onImportPresets(await file.text());
      } catch (err) {
        onError(
          err instanceof Error
            ? err.message
            : t('Failed to import preset', 'Ошибка импорта пресета'),
        );
      }
    })();
  };

  const handleImportBackupFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    void (async () => {
      try {
        await onImportFullBackup(await file.text());
      } catch (err) {
        onError(
          err instanceof Error
            ? err.message
            : t('Failed to import backup', 'Ошибка импорта бэкапа'),
        );
      }
    })();
  };

  return (
    <div className={styles.grid}>
      {/* Presets + Ears Compatibility */}
      <section className={styles.card}>
        <div>
          <h3 className={styles.title}>
            {t('Presets & Ears Compatibility', 'Пресеты и совместимость с Ears')}
          </h3>
          <span className={styles.sub}>
            {t(
              'Direct JSON import from "Ears: Bass Boost, EQ Any Audio!" and reverse export',
              'Прямой импорт JSON из «Ears: Bass Boost, EQ Any Audio!» и обратный экспорт',
            )}
          </span>
        </div>

        <div className={styles.row}>
          <input
            type="text"
            className={styles.input}
            placeholder={t('New preset name…', 'Название нового пресета…')}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <button
            type="button"
            className={`${styles.btn} ${styles.btnPrimary}`}
            disabled={!newName.trim()}
            onClick={() => {
              void onSaveNew(newName);
              setNewName('');
            }}
          >
            <Plus size={14} />
            {t('Save', 'Сохранить')}
          </button>
        </div>

        <div className={styles.row}>
          <input
            ref={presetFileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={handleImportPresetFile}
          />
          <button
            type="button"
            className={styles.btn}
            onClick={() => presetFileRef.current?.click()}
          >
            <Upload size={14} />
            {t('Import (Studio / Ears)', 'Импорт (Studio / Ears JSON)')}
          </button>
          <button
            type="button"
            className={styles.btn}
            onClick={() => {
              const list = customPresets.length > 0 ? customPresets : presets;
              downloadJson('pulse-plus-presets.json', exportPresetsAsStudioJson(list));
            }}
          >
            <Download size={14} />
            {t('Export Pulse+', 'Экспорт Pulse+')}
          </button>
          <button
            type="button"
            className={styles.btn}
            title={t(
              'Export active preset in Ears JSON format ({ frequencies, gains, qs })',
              'Экспортировать активный пресет в формат Ears ({ frequencies, gains, qs })',
            )}
            onClick={() => {
              const targets = activePreset ? [activePreset] : presets.slice(0, 1);
              downloadJson('ears-presets.json', exportPresetsAsEarsJson(targets));
            }}
          >
            <Download size={14} />
            {t('Export Ears', 'Экспорт в Ears')}
          </button>
        </div>

        <div className={styles.list}>
          {presets.map((preset) => {
            const earsOk = isStrictlyEarsCompatible(preset.dsp);
            const isEditing = editingId === preset.id;
            return (
              <div
                key={preset.id}
                className={`${styles.item} ${preset.id === activePresetId ? styles.itemActive : ''}`}
              >
                {isEditing ? (
                  <div className={styles.row} style={{ flex: 1 }}>
                    <input
                      type="text"
                      className={styles.input}
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                    />
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.btnPrimary}`}
                      onClick={() => {
                        void onRename(preset.id, editingName);
                        setEditingId(null);
                      }}
                    >
                      <Save size={13} />
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      className={styles.itemBtn}
                      onClick={() => onSelectPreset(preset.id)}
                    >
                      <span>{preset.name}</span>
                      {preset.source === 'ears' && (
                        <span className={`${styles.tag} ${styles.tagEars}`}>Ears</span>
                      )}
                      {earsOk && preset.source !== 'ears' && (
                        <span className={styles.tag}>{t('Ears-compat', 'Ears-совм.')}</span>
                      )}
                      {preset.builtIn && <span className={styles.tag}>Pulse+</span>}
                    </button>

                    {!preset.builtIn && (
                      <>
                        <button
                          type="button"
                          className={styles.smallIconBtn}
                          title={t('Rename', 'Переименовать')}
                          onClick={() => {
                            setEditingId(preset.id);
                            setEditingName(preset.name);
                          }}
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          className={styles.smallIconBtn}
                          title={t('Delete', 'Удалить')}
                          onClick={() => void onDelete(preset.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Per-Site Profiles + Full Backup + Undo History */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <section className={styles.card}>
          <div>
            <h3 className={styles.title}>{t('Per-Site Profiles', 'Профили по сайтам')}</h3>
            <span className={styles.sub}>
              {t(
                'Automatic preset for YouTube, Twitch, Spotify, and more',
                'Автоматический пресет для YouTube, Twitch, Spotify и др.',
              )}
            </span>
          </div>

          <div className={styles.siteChips}>
            {FEATURED_SITES.map((s) => (
              <button
                key={s.host}
                type="button"
                className={styles.btn}
                style={{ height: 26, padding: '0 9px', fontSize: 11.5 }}
                onClick={() => setSiteHost(s.host)}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className={styles.row}>
            <input
              type="text"
              className={styles.input}
              placeholder="youtube.com"
              value={siteHost}
              onChange={(e) => setSiteHost(e.target.value)}
            />
            <select
              className={styles.select}
              value={sitePresetId}
              onChange={(e) => setSitePresetId(e.target.value)}
            >
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary}`}
              onClick={() => void onSetSiteProfile(siteHost, sitePresetId)}
            >
              <Globe size={14} />
              {t('Bind', 'Привязать')}
            </button>
          </div>

          {Object.values(siteProfiles).length > 0 && (
            <div className={styles.list} style={{ maxHeight: 140 }}>
              {Object.values(siteProfiles).map((profile) => {
                const preset = presets.find((p) => p.id === profile.presetId);
                return (
                  <div key={profile.host} className={styles.item}>
                    <span style={{ fontSize: 12.5, fontWeight: 600 }}>{profile.host}</span>
                    <span className={styles.tag}>
                      {preset?.name ?? t('Preset deleted', 'Пресет удалён')}
                    </span>
                    <button
                      type="button"
                      className={styles.smallIconBtn}
                      title={t('Remove site profile', 'Удалить профиль сайта')}
                      onClick={() => void onRemoveSiteProfile(profile.host)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className={styles.card}>
          <div>
            <h3 className={styles.title}>
              {t('Change History & Backup', 'История изменений и бэкап')}
            </h3>
            <span className={styles.sub}>
              {t(
                'Click any step to restore (Ctrl/Cmd+Z)',
                'Нажмите на любой шаг для перехода (Ctrl/Cmd+Z)',
              )}
            </span>
          </div>

          <div className={styles.list} style={{ maxHeight: 130 }}>
            {[...historyEntries].reverse().map((entry, revIdx) => {
              const actualIdx = historyEntries.length - 1 - revIdx;
              return (
                <button
                  key={entry.id}
                  type="button"
                  className={`${styles.historyItem} ${
                    actualIdx === historyIndex ? styles.historyCurrent : ''
                  }`}
                  onClick={() => onJumpHistory(actualIdx)}
                >
                  <span>{entry.label}</span>
                  <span>
                    {new Date(entry.at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </button>
              );
            })}
          </div>

          <div className={styles.row}>
            <input
              ref={backupFileRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={handleImportBackupFile}
            />
            <button
              type="button"
              className={styles.btn}
              onClick={() => {
                void (async () => {
                  const json = await onExportFullBackup();
                  downloadJson(
                    `pulse-plus-backup-${new Date().toISOString().slice(0, 10)}.json`,
                    json,
                  );
                })();
              }}
            >
              <Download size={14} />
              {t('Export all settings', 'Экспорт всех настроек')}
            </button>
            <button
              type="button"
              className={styles.btn}
              onClick={() => backupFileRef.current?.click()}
            >
              <Upload size={14} />
              {t('Import backup', 'Импорт бэкапа')}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
