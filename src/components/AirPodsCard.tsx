import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Headphones, RefreshCw } from 'lucide-react';
import { useAirPods } from '@/hooks/useAirPods';
import type { AirPodsErrorCode, AirPodsMode, AirPodsStatusResponse } from '@/services/airpodsTypes';
import styles from './AirPodsCard.module.css';

const OPEN_STORAGE_KEY = 'pulse.airpodsCardOpen';

const NOISE_MODES: readonly { id: AirPodsMode; label: string }[] = [
  { id: 'off', label: 'Выкл.' },
  { id: 'transparency', label: 'Прозрачность' },
  { id: 'adaptive', label: 'Адаптивность' },
  { id: 'anc', label: 'Шумоподавление' },
];

/** Setup & connection states are optional (calm neutral style, never alarming red). */
const NEUTRAL_ERROR_CODES = new Set<AirPodsErrorCode>([
  'NO_HOST',
  'NO_CLI',
  'NOT_CONNECTED',
  'APP_NOT_RUNNING',
  'UNSUPPORTED_OS',
]);

function readInitialOpen(): boolean {
  try {
    return window.localStorage.getItem(OPEN_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function modeLabel(mode: AirPodsMode | null, canReadStatus: boolean): string {
  if (!canReadStatus) return 'Чтение недоступно';
  if (mode === null) return 'Неизвестно';
  return NOISE_MODES.find((m) => m.id === mode)?.label ?? 'Неизвестно';
}

function getHeaderBadge(
  status: AirPodsStatusResponse | null,
  loading: boolean,
): { text: string; tone: 'ok' | 'warn' | 'neutral' } {
  if (loading && !status) return { text: 'Проверка…', tone: 'neutral' };
  if (!status) return { text: 'Не настроено', tone: 'neutral' };

  switch (status.errorCode) {
    case 'NO_HOST':
      return { text: 'Нет хоста', tone: 'neutral' };
    case 'NO_CLI':
      return { text: 'Нет CLI', tone: 'neutral' };
    case 'NOT_CONNECTED':
      return { text: 'Не подключены', tone: 'neutral' };
    case 'APP_NOT_RUNNING':
      return { text: 'LibrePods выкл.', tone: 'neutral' };
    case 'UNSUPPORTED_OS':
      return { text: 'Недоступно', tone: 'neutral' };
    case 'AMBIGUOUS_DEVICE':
      return { text: 'Несколько устр.', tone: 'warn' };
    default:
      break;
  }

  if (status.ok) {
    if (status.canReadStatus && status.mode) {
      const activeLabel = NOISE_MODES.find((m) => m.id === status.mode)?.label;
      if (activeLabel) return { text: activeLabel, tone: 'ok' };
    }
    return status.canReadStatus
      ? { text: 'Подключено', tone: 'ok' }
      : { text: 'LibrePods', tone: 'ok' };
  }

  return { text: 'Ошибка', tone: 'warn' };
}

function getDistinctErrorMessage(status: AirPodsStatusResponse): string {
  switch (status.errorCode) {
    case 'NO_HOST':
      return (
        status.error ??
        'Нет native-хоста (com.audiostudio.airpods). Если нужно управление AirPods, установите хост скриптом из native-host/scripts/.'
      );
    case 'NO_CLI':
      return status.error ?? 'Не найден CLI для AirPods (pods-control или librepods-ctl.exe).';
    case 'NOT_CONNECTED':
      return status.error ?? 'AirPods не подключены. Подключите наушники и нажмите «Обновить».';
    case 'APP_NOT_RUNNING':
      return status.error ?? 'Запустите приложение LibrePods на Windows.';
    default:
      return status.error ?? 'Не удалось выполнить команду AirPods.';
  }
}

export function AirPodsCard() {
  const { status, loading, busy, actionHint, refresh, setMode, setConversationAwareness } =
    useAirPods();
  const [open, setOpen] = useState<boolean>(readInitialOpen);
  const [copiedId, setCopiedId] = useState(false);

  const toggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(OPEN_STORAGE_KEY, next ? '1' : '0');
      } catch {
        /* ignore storage quota errors */
      }
      if (next && !status?.ok && !loading) {
        void refresh();
      }
      return next;
    });
  };

  const badge = getHeaderBadge(status, loading);
  const supportedSet = new Set<AirPodsMode>(status?.supportedModes ?? []);
  const fatalMissing =
    !status ||
    status.errorCode === 'NO_HOST' ||
    status.errorCode === 'NO_CLI' ||
    status.errorCode === 'NOT_CONNECTED' ||
    status.errorCode === 'UNSUPPORTED_OS';

  const canReadStatus = Boolean(status?.canReadStatus);
  const canControlModes = !loading && !busy && !fatalMissing && supportedSet.size > 0;
  const canControlCa = !loading && !busy && !fatalMissing && status.conversationAwarenessSupported;

  const isWindowsLimited =
    status?.ok === true && status.platform === 'win32' && !status.canReadStatus;

  const isNeutralStatus = Boolean(status?.errorCode && NEUTRAL_ERROR_CODES.has(status.errorCode));

  const extensionId = typeof chrome !== 'undefined' && chrome.runtime?.id ? chrome.runtime.id : '';

  const copyExtensionId = () => {
    if (!extensionId) return;
    void navigator.clipboard.writeText(extensionId).then(() => {
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    });
  };

  return (
    <section className={styles.card} aria-label="Управление AirPods Pro">
      <div className={styles.headerRow}>
        <button
          type="button"
          className={styles.sectionBtn}
          aria-expanded={open}
          onClick={toggleOpen}
        >
          <span className={styles.titleGroup}>
            <Headphones size={14} />
            <span className={styles.deviceName} title={status?.deviceName ?? 'AirPods Pro 3'}>
              {status?.deviceName ?? 'AirPods Pro 3'}
            </span>
          </span>

          <span className={styles.headerRight}>
            <span
              className={`${styles.badge} ${
                badge.tone === 'ok' ? styles.badgeOk : badge.tone === 'warn' ? styles.badgeWarn : ''
              }`}
            >
              {badge.text}
            </span>
            {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </span>
        </button>

        {open && (
          <button
            type="button"
            className={styles.iconBtn}
            disabled={loading || busy}
            title="Перечитать состояние AirPods"
            aria-label="Перечитать состояние AirPods"
            onClick={() => void refresh()}
          >
            <RefreshCw size={12} className={loading || busy ? styles.spin : ''} />
          </button>
        )}
      </div>

      {open && (
        <div className={styles.body}>
          {/* Calm neutral card for optional setup/disconnect states; red only for runtime errors */}
          {status && !status.ok && (
            <div
              className={`${styles.statusMsg} ${
                isNeutralStatus ? styles.statusNeutral : styles.statusError
              }`}
              role="status"
            >
              <span>{getDistinctErrorMessage(status)}</span>
              {status.errorCode === 'NO_HOST' && extensionId && (
                <div className={styles.idRow}>
                  <code className={styles.idCode} title="ID расширения для скрипта установки">
                    ID: {extensionId}
                  </code>
                  <button type="button" className={styles.copyBtn} onClick={copyExtensionId}>
                    {copiedId ? <Check size={11} /> : <Copy size={11} />}
                    {copiedId ? 'Скопировано' : 'Копировать'}
                  </button>
                </div>
              )}
            </div>
          )}

          {actionHint && (
            <div className={`${styles.statusMsg} ${styles.statusHint}`} role="status">
              {actionHint}
            </div>
          )}

          {/* Noise Control Modes */}
          <div className={styles.block}>
            <div className={styles.labelRow}>
              <span className={styles.label}>Управление шумом</span>
              <span className={styles.stateValue}>
                {fatalMissing ? 'Недоступно' : modeLabel(status?.mode ?? null, canReadStatus)}
              </span>
            </div>
            <div className={styles.seg4} role="group" aria-label="Управление шумом AirPods">
              {NOISE_MODES.map((m) => {
                const isSupported = supportedSet.has(m.id);
                const isActive = canReadStatus && status?.mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={styles.segBtn}
                    title={m.label}
                    disabled={!canControlModes || !isSupported}
                    aria-pressed={isActive}
                    onClick={() => void setMode(m.id)}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Conversation Awareness */}
          <div className={styles.block}>
            <div className={styles.labelRow}>
              <span className={styles.label}>Распознавание разговора</span>
              <span className={styles.stateValue}>
                {!status?.conversationAwarenessSupported
                  ? 'Недоступно'
                  : status.conversationAwareness === true
                    ? 'Вкл.'
                    : status.conversationAwareness === false
                      ? 'Выкл.'
                      : 'Неизвестно'}
              </span>
            </div>
            <div className={styles.seg2} role="group" aria-label="Распознавание разговора AirPods">
              <button
                type="button"
                className={styles.segBtn}
                disabled={!canControlCa}
                aria-pressed={canReadStatus && status?.conversationAwareness === false}
                onClick={() => void setConversationAwareness(false)}
              >
                Выкл.
              </button>
              <button
                type="button"
                className={styles.segBtn}
                disabled={!canControlCa}
                aria-pressed={canReadStatus && status?.conversationAwareness === true}
                onClick={() => void setConversationAwareness(true)}
              >
                Вкл.
              </button>
            </div>
          </div>

          {/* Honest limitation note on Windows where librepods-ctl is write-only */}
          {isWindowsLimited && (
            <div className={`${styles.statusMsg} ${styles.statusNeutral}`}>
              Windows (librepods-ctl): режимы шумоподавления отправляются в запущенный LibrePods.
              Чтение текущего статуса и «Распознавание разговора» этим CLI не поддерживаются.
            </div>
          )}
        </div>
      )}
    </section>
  );
}
