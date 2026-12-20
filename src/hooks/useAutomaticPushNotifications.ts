import { useEffect } from 'react';
import { automaticPushRegistration } from '../lib/automaticPushRegistration';
import { enablePushNotifications, getPushPermission, isPushSupported } from '../lib/pushNotifications';

export function useAutomaticPushNotifications(userId?: string) {
  useEffect(() => {
    if (!userId || !isPushSupported()) return;
    const setup = automaticPushRegistration({
      permission: getPushPermission,
      enable: (askPermission) => enablePushNotifications(userId, askPermission),
      later: (callback, delay) => { const timer = window.setTimeout(callback, delay); return () => window.clearTimeout(timer); },
    });
    const interact = (event: Event) => { if (event.isTrusted) setup.interact(); };
    const resume = () => { if (document.visibilityState === 'visible') setup.resume(); };
    // Click covers touch taps and keyboard-activated controls, including Safari.
    document.addEventListener('click', interact, true);
    document.addEventListener('keydown', interact, true);
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
    window.addEventListener('focus', resume);
    let permissionStatus: PermissionStatus | undefined;
    let stopped = false;
    void navigator.permissions?.query({ name: 'notifications' }).then(status => {
      if (stopped) return;
      permissionStatus = status; status.addEventListener('change', resume);
    }).catch(() => { /* Safari may not expose notification permission queries. */ });
    return () => {
      stopped = true; setup.stop();
      document.removeEventListener('click', interact, true);
      document.removeEventListener('keydown', interact, true);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', resume);
      window.removeEventListener('focus', resume);
      permissionStatus?.removeEventListener('change', resume);
    };
  }, [userId]);
}
