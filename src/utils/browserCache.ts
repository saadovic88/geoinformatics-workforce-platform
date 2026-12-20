/** Browser cache is optional: quota/privacy errors must never stop a server save. */
export function cacheCompanyValue(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    console.warn('Browser cache unavailable; central database saving remains active.');
    return false;
  }
}
