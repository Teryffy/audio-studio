import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Headphones, RefreshCw } from 'lucide-react';
import { useAirPods } from '@/hooks/useAirPods';
import type { AirPodsErrorCode, AirPodsMode, AirPodsStatusResponse } from '@/services/airpodsTypes';
import { createTranslator, type UiLocale } from '@/utils/i18n';
import styles from './AirPodsCard.module.css';

interface Props {
  locale: UiLocale;
}

const OPEN_STORAGE_KEY = 'pulse.airpodsCardOpen';

const NOISE_MODES: readonly { id: AirPodsMode; en: string; ru: string }[] = [
  { id: 'off', en: 'Off', ru: 'Выкл.' },
  { id: 'transparency', en: 'Transparency', ru: 'Прозрачность' },
  { id: 'adaptive', en: 'Adaptive', ru: 'Адаптивность' },
  { id: 'anc', en: 'Noise Cancel', ru: 'Шумоподавление' },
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

function getModeLabel(mode: AirPodsMode, locale: UiLocale): string {
  const found = NOISE_MODES.find((m) => m.id === mode);
  if (!found) return locale === 'ru' ? 'Неизвестно' : 'Unknown';
  return locale === 'ru' ? found.ru : found.en;
}

function modeReadout(mode: AirPodsMode | null, canReadStatus: boolean, locale: UiLocale): string {
  if (!canReadStatus) return locale === 'ru' ? 'Чтение недоступно' : 'Readback unavailable';
  if (mode === null) return locale === 'ru' ? 'Неизвестно' : 'Unknown';
  return getModeLabel(mode, locale);
}

function getHeaderBadge(
  status: AirPodsStatusResponse | null,
  loading: boolean,
  locale: UiLocale,
): { text: string; tone: 'ok' | 'warn' | 'neutral' } {
  const t = createTranslator(locale);
  if (loading && !status) return { text: t('Checking…', 'Проверка…'), tone: 'neutral' };
  if (!status) return { text: t('Not set up', 'Не настроено'), tone: 'neutral' };

  switch (status.errorCode) {
    case 'NO_HOST':
      return { text: t('No host', 'Нет хоста'), tone: 'neutral' };
    case 'NO_CLI':
      return { text: t('No CLI', 'Нет CLI'), tone: 'neutral' };
    case 'NOT_CONNECTED':
      return { text: t('Disconnected', 'Не подключены'), tone: 'neutral' };
    case 'APP_NOT_RUNNING':
      return { text: t('LibrePods off', 'LibrePods выкл.'), tone: 'neutral' };
    case 'UNSUPPORTED_OS':
      return { text: t('Unavailable', 'Недоступно'), tone: 'neutral' };
    case 'AMBIGUOUS_DEVICE':
      return { text: t('Multiple devices', 'Несколько устр.'), tone: 'warn' };
    default:
      break;
  }

  if (status.ok) {
    if (status.canReadStatus && status.mode) {
      return { text: getModeLabel(status.mode, locale), tone: 'ok' };
    }
    return status.canReadStatus
      ? { text: t('Connected', 'Подключено'), tone: 'ok' }
      : { text: 'LibrePods', tone: 'ok' };
  }

  return { text: t('Error', 'Ошибка'), tone: 'warn' };
}

function getDistinctErrorMessage(status: AirPodsStatusResponse, locale: UiLocale): string {
  const t = createTranslator(locale);
  switch (status.errorCode) {
    case 'NO_HOST':
      return t(
        'Native host com.audiostudio.airpods is not installed (or extension ID mismatch). Run the setup script from native-host/scripts/ if you want hardware AirPods control.',
        'Native-хост com.audiostudio.airpods не установлен (или не совпадает ID расширения). Если нужно управление AirPods, запустите скрипт из native-host/scripts/.',
      );
    case 'NO_CLI':
      return status.platform === 'win32'
        ? t(
            'librepods-ctl.exe not found. Install LibrePods for Windows (github.com/raab-ing/librepods-windows).',
            'CLI librepods-ctl.exe не найден. Установите LibrePods для Windows (github.com/raab-ing/librepods-windows).',
          )
        : t(
            'pods-control CLI not found. Install via Homebrew: brew install raulgg/tap/pods-control',
            'CLI pods-control не найден. Установите: brew install raulgg/tap/pods-control',
          );
    case 'NOT_CONNECTED':
      return t(
        'AirPods are not connected. Pair/connect them over Bluetooth and click Refresh.',
        'AirPods не подключены. Подключите наушники по Bluetooth и нажмите «Обновить».',
      );
    case 'APP_NOT_RUNNING':
      return t(
        'Could not connect to LibrePods. Make sure the LibrePods desktop app is running in the Windows tray.',
        'Не удалось подключиться к LibrePods. Убедитесь, что приложение LibrePods запущено в трее Windows.',
      );
    case 'AMBIGUOUS_DEVICE':
      return t(
        'Multiple AirPods/Beats devices are connected. Select your target pair as the macOS audio output.',
        'Подключено несколько устройств AirPods/Beats. Выберите нужные AirPods выводом звука в macOS.',
      );
    case 'NO_OP':
      return t(
        'AirPods did not confirm the change. Make sure they are in-ear and selected as audio output.',
        'Наушники не подтвердили изменение. Убедитесь, что AirPods надеты и выбраны как вывод звука.',
      );
    case 'UNSUPPORTED':
      return t(
        'This mode or feature is unsupported on this device (or "Off Listening Mode" is disabled in macOS settings).',
        'Режим или функция не поддерживается (или отключено «Разрешить выкл.» в настройках macOS).',
      );
    case 'TIMEOUT':
      return t(
        'Timed out waiting for the AirPods CLI.',
        'Превышено время ожидания ответа от CLI AirPods.',
      );
    case 'UNSUPPORTED_OS':
      return t(
        'Unsupported OS. macOS and Windows are supported.',
        'Платформа не поддерживается. Поддерживаются macOS и Windows.',
      );
    default:
      return (
        status.error ??
        t('Failed to execute AirPods command.', 'Не удалось выполнить команду AirPods.')
      );
  }
}

export function AirPodsCard({ locale }: Props) {
  const t = createTranslator(locale);
  const { status, loading, busy, actionHint, refresh, setMode, setConversationAwareness } =
    useAirPods(locale);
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

  const badge = getHeaderBadge(status, loading, locale);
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
    <section
      className={styles.card}
      aria-label={t('AirPods Pro Control', 'Управление AirPods Pro')}
    >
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
            title={t('Refresh AirPods status', 'Перечитать состояние AirPods')}
            aria-label={t('Refresh AirPods status', 'Перечитать состояние AirPods')}
            onClick={() => void refresh()}
          >
            <RefreshCw size={12} className={loading || busy ? styles.spin : ''} />
          </button>
        )}
      </div>

      {open && (
        <div className={styles.body}>
          {status && !status.ok && (
            <div
              className={`${styles.statusMsg} ${
                isNeutralStatus ? styles.statusNeutral : styles.statusError
              }`}
              role="status"
            >
              <span>{getDistinctErrorMessage(status, locale)}</span>
              {status.errorCode === 'NO_HOST' && extensionId && (
                <div className={styles.idRow}>
                  <code
                    className={styles.idCode}
                    title={t(
                      'Extension ID for the install script',
                      'ID расширения для скрипта установки',
                    )}
                  >
                    ID: {extensionId}
                  </code>
                  <button type="button" className={styles.copyBtn} onClick={copyExtensionId}>
                    {copiedId ? <Check size={11} /> : <Copy size={11} />}
                    {copiedId ? t('Copied', 'Скопировано') : t('Copy', 'Копировать')}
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
              <span className={styles.label}>{t('Noise Control', 'Управление шумом')}</span>
              <span className={styles.stateValue}>
                {fatalMissing
                  ? t('Unavailable', 'Недоступно')
                  : modeReadout(status?.mode ?? null, canReadStatus, locale)}
              </span>
            </div>
            <div
              className={styles.seg4}
              role="group"
              aria-label={t('AirPods Noise Control', 'Управление шумом AirPods')}
            >
              {NOISE_MODES.map((m) => {
                const isSupported = supportedSet.has(m.id);
                const isActive = canReadStatus && status?.mode === m.id;
                const label = locale === 'ru' ? m.ru : m.en;
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={styles.segBtn}
                    title={label}
                    disabled={!canControlModes || !isSupported}
                    aria-pressed={isActive}
                    onClick={() => void setMode(m.id)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Conversation Awareness */}
          <div className={styles.block}>
            <div className={styles.labelRow}>
              <span className={styles.label}>
                {t('Conversation Awareness', 'Распознавание разговора')}
              </span>
              <span className={styles.stateValue}>
                {!status?.conversationAwarenessSupported
                  ? t('Unavailable', 'Недоступно')
                  : status.conversationAwareness === true
                    ? t('On', 'Вкл.')
                    : status.conversationAwareness === false
                      ? t('Off', 'Выкл.')
                      : t('Unknown', 'Неизвестно')}
              </span>
            </div>
            <div
              className={styles.seg2}
              role="group"
              aria-label={t('AirPods Conversation Awareness', 'Распознавание разговора AirPods')}
            >
              <button
                type="button"
                className={styles.segBtn}
                disabled={!canControlCa}
                aria-pressed={canReadStatus && status?.conversationAwareness === false}
                onClick={() => void setConversationAwareness(false)}
              >
                {t('Off', 'Выкл.')}
              </button>
              <button
                type="button"
                className={styles.segBtn}
                disabled={!canControlCa}
                aria-pressed={canReadStatus && status?.conversationAwareness === true}
                onClick={() => void setConversationAwareness(true)}
              >
                {t('On', 'Вкл.')}
              </button>
            </div>
          </div>

          {/* Honest limitation note on Windows where librepods-ctl is write-only */}
          {isWindowsLimited && (
            <div className={`${styles.statusMsg} ${styles.statusNeutral}`}>
              {t(
                'Windows (librepods-ctl): noise control commands are sent to the running LibrePods app. Status readback and Conversation Awareness are not supported by this CLI.',
                'Windows (librepods-ctl): режимы шумоподавления отправляются в запущенный LibrePods. Чтение текущего статуса и «Распознавание разговора» этим CLI не поддерживаются.',
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
