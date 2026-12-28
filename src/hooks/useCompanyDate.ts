import { useEffect, useState } from 'react';
import { companyDate } from '../utils/companyDate';

// Keep an open dashboard on the Cairo calendar even if a device sleeps overnight.
export function useCompanyDate() {
  const [date, setDate] = useState(() => companyDate());
  useEffect(() => {
    let timer: number;
    const update = () => {
      window.clearTimeout(timer);
      setDate(companyDate());
      timer = window.setTimeout(update, 60_000 - Date.now() % 60_000);
    };
    update();
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
    };
  }, []);
  return date;
}
