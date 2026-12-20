type Permission = NotificationPermission | 'unsupported';
interface Setup {
  permission: () => Permission;
  enable: (askPermission: boolean) => Promise<{ ok: boolean }>;
  later: (callback: () => void, delay: number) => () => void;
}

// Permission prompts must stay in the synchronous click/key event call stack.
// Network retries never request permission or interrupt the employee's work.
export function automaticPushRegistration(setup: Setup) {
  let stopped = false, busy = false, registered = false, asked = false, failures = 0;
  let cancelRetry: (() => void) | undefined;
  const attempt = (gesture = false, refresh = false) => {
    const permission = setup.permission();
    if (permission !== 'granted') registered = false;
    if (stopped || busy || permission === 'unsupported' || permission === 'denied') return;
    if (permission === 'default' && (!gesture || asked)) return;
    if (registered && !refresh) return;
    if (permission === 'default') asked = true;
    cancelRetry?.(); cancelRetry = undefined;
    busy = true;
    // Call before awaiting anything, preserving transient user activation.
    void setup.enable(permission === 'default').then(result => {
      if (stopped) return;
      registered = result.ok;
      if (result.ok) failures = 0;
      else retry();
    }).catch(() => { if (!stopped) retry(); }).finally(() => { busy = false; });
  };
  const retry = () => {
    if (setup.permission() !== 'granted' || failures >= 3) return;
    const delay = [10000, 30000, 60000][failures++];
    cancelRetry = setup.later(() => { cancelRetry = undefined; attempt(); }, delay);
  };
  attempt();
  return {
    interact: () => attempt(true),
    resume: () => { failures = 0; attempt(false, true); },
    stop: () => { stopped = true; cancelRetry?.(); },
  };
}
