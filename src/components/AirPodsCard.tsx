import { useState } from 'react';
import { Check, Copy, Headphones, RefreshCw } from 'lucide-react';
import { useAirPods } from '@/hooks/useAirPods';
import type { AirPodsMode, AirPodsStatusResponse } from '@/services/airpodsTypes';
import styles from './AirPodsCard.module.css';

const NOISE_MODES: readonly { id: AirPodsMode; label: string }[] = [
  { id: 'off', label: 'Выкл.' },
  { id: 'transparency', label: 'Прозрачность' },
  { id: 'adaptive', label: 'Адаптивность' },
  { id: 'anc', label: 'Шумоподавление' },
];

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
  if (!status) return { text: 'Нет хоста', tone: 'warn' };

  switch (status.errorCode) {
    case 'NO_HOST':
      return { text: 'Нет хоста', tone: 'warn' };
    case 'NO_CLI':
      return { text: 'Нет CLI', tone: 'warn' };
    case 'NOT_CONNECTED':
      return { text: 'Не подключены', tone: 'warn' };
    case 'APP_NOT_RUNNING':
      return { text: 'LibrePods выкл.', tone: 'warn' };
    case 'AMBIGUOUS_DEVICE':
      return { text: 'Несколько устр.', tone: 'warn' };
    default:
      break;
  }

  if (status.ok) {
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
        'Нет native-хоста (com.audiostudio.airpods). Установите хост скриптом из native-host/scripts/.'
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
  const [copiedId, setCopiedId] = useState(false);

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
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <Headphones size={14} />
          <span className={styles.deviceName} title={status?.deviceName ?? 'AirPods Pro 3'}>
            {status?.deviceName ?? 'AirPods Pro 3'}
          </span>
        </div>

        <div className={styles.headerRight}>
          <span
            className={`${styles.badge} ${
              badge.tone === 'ok' ? styles.badgeOk : badge.tone === 'warn' ? styles.badgeWarn : ''
            }`}
          >
            {badge.text}
          </span>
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
        </div>
      </div>

      {/* Distinct status error banner: no host / no CLI / not connected / CLI errors */}
      {status && !status.ok && (
        <div className={`${styles.statusMsg} ${styles.statusError}`} role="status">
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
        <div className={`${styles.statusMsg} ${styles.statusInfo}`}>
          Windows (librepods-ctl): режимы шумоподавления отправляются в запущенный LibrePods. Чтение
          текущего статуса и «Распознавание разговора» этим CLI не поддерживаются.
        </div>
      )}
    </section>
  );
}
