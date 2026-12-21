import React, { useEffect, useState } from 'react';
import { UserAvatar } from './UserAvatar';
import { supabase } from '../../lib/supabase';
import type { CompanionOutfit } from '../../utils/personalCompanion';

/** Personal sprite sheets are generated from that employee's own photo only. */
export function CompanionCharacter({ userId, src, name, outfit, wave = false }: { userId: string; src?: string; name: string; outfit: CompanionOutfit; wave?: boolean }) {
  const [sheet, setSheet] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [sheetRatio, setSheetRatio] = useState(0.7);
  const [celebrating, setCelebrating] = useState(false);
  useEffect(() => {
    let active = true;
    setLoaded(false); setSheet('');
    let objectUrl: string | undefined;
    if (supabase) supabase.storage.from('avatars').download(`${userId}/companion-v1.png`).then(({data, error}) => {
      if (!active || error || !data) return;
      objectUrl = URL.createObjectURL(data);
      const image = new Image();
      image.onload = () => { if (active && image.naturalWidth > 0) { setSheetRatio(image.naturalWidth / image.naturalHeight); setSheet(objectUrl!); setLoaded(true); } };
      image.onerror = () => { if (active) setLoaded(false); };
      image.src = objectUrl;
    }).catch(() => { if (active) setLoaded(false); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [userId]);
  useEffect(() => {
    if (!wave) { setCelebrating(false); return; }
    setCelebrating(true);
    const timeout = window.setTimeout(() => setCelebrating(false), 900);
    return () => window.clearTimeout(timeout);
  }, [wave, outfit]);
  const column = celebrating ? 2 : wave ? 1 : 0;
  const row = outfit === 'casual' ? 1 : 0;
  if (!loaded) return <span className="gi-companion-fallback" aria-hidden="true"><UserAvatar src={src} name={name} size="lg" rounded="full" /></span>;
  return <span className="gi-companion-character" aria-hidden="true"><span className={`gi-companion-sprite ${wave ? 'gi-companion-sprite-active' : ''}`} style={{ aspectRatio: sheetRatio, width: sheetRatio <= 0.7 ? 'auto' : '100%', height: sheetRatio <= 0.7 ? '100%' : 'auto', backgroundImage: `url("${sheet}")`, backgroundPosition: `${column * 50}% ${row * 50}%` }} /></span>;
}
