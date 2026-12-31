import { useCallback, useEffect, useState } from 'react';
import type { AirPodsMode, AirPodsStatusResponse } from '@/services/airpodsTypes';
import { errorMessage, sendToBackground } from '@/services/messages';
import type { UiLocale } from '@/utils/i18n';

const FALLBACK_ERROR_STATUS = (error: string): AirPodsStatusResponse => ({
  ok: false,
  mode: null,
  conversationAwareness: null,
  supportedModes: [],
  error,
  errorCode: 'NO_HOST',
  deviceName: null,
  conversationAwarenessSupported: false,
  canReadStatus: false,
  platform: null,
});

export function useAirPods(locale: UiLocale = 'en') {
  const [status, setStatus] = useState<AirPodsStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [actionHint, setActionHint] = useState<string | null>(null);

  const flashHint = useCallback((text: string) => {
    setActionHint(text);
    window.setTimeout(() => {
      setActionHint((prev) => (prev === text ? null : prev));
    }, 2600);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await sendToBackground('airpods:request', { action: 'getStatus' });
      setStatus(res);
    } catch (err) {
      setStatus(FALLBACK_ERROR_STATUS(errorMessage(err)));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await sendToBackground('airpods:request', { action: 'getStatus' });
        if (active) setStatus(res);
      } catch (err) {
        if (active) setStatus(FALLBACK_ERROR_STATUS(errorMessage(err)));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const setMode = useCallback(
    async (mode: AirPodsMode) => {
      setBusy(true);
      try {
        const res = await sendToBackground('airpods:request', { action: 'setMode', mode });
        setStatus(res);
        if (res.ok && !res.canReadStatus) {
          flashHint(
            locale === 'ru' ? 'Команда отправлена в LibrePods' : 'Command sent to LibrePods',
          );
        }
      } catch (err) {
        setStatus(FALLBACK_ERROR_STATUS(errorMessage(err)));
      } finally {
        setBusy(false);
      }
    },
    [flashHint, locale],
  );

  const setConversationAwareness = useCallback(async (enabled: boolean) => {
    setBusy(true);
    try {
      const res = await sendToBackground('airpods:request', {
        action: 'setConversationAwareness',
        enabled,
      });
      setStatus(res);
    } catch (err) {
      setStatus(FALLBACK_ERROR_STATUS(errorMessage(err)));
    } finally {
      setBusy(false);
    }
  }, []);

  return {
    status,
    loading,
    busy,
    actionHint,
    refresh,
    setMode,
    setConversationAwareness,
  };
}
