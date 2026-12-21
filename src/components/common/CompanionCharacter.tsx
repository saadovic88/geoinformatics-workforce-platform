import React, { useEffect, useState } from 'react';
import { UserAvatar } from './UserAvatar';
import { supabase } from '../../lib/supabase';
import { companionFrame, type CompanionOutfit, type CompanionPose } from '../../utils/personalCompanion';

export function useCompanionSprite(userId: string) {
  const [sheet, setSheet] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [sheetRatio, setSheetRatio] = useState(0.7);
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
  return { sheet, loaded, sheetRatio };
}
export type CompanionSprite = ReturnType<typeof useCompanionSprite>;
export function CompanionCharacter({ sprite, src, name, outfit, pose = 'automatic', wave = false }: { sprite: CompanionSprite; src?: string; name: string; outfit: CompanionOutfit; pose?: CompanionPose; wave?: boolean }) {
  const { sheet, loaded, sheetRatio } = sprite;
  const frame = companionFrame(outfit, pose, wave);
  const column = frame % 3;
  const row = Math.floor(frame / 3);
  if (!loaded) return <span className="gi-companion-fallback" aria-hidden="true"><UserAvatar src={src} name={name} size="lg" rounded="full" /></span>;
  return <span className="gi-companion-character" aria-hidden="true"><span className={`gi-companion-sprite ${pose === 'automatic' && wave ? 'gi-companion-sprite-active' : ''}`} style={{ aspectRatio: sheetRatio, width: sheetRatio <= 0.7 ? 'auto' : '100%', height: sheetRatio <= 0.7 ? '100%' : 'auto', backgroundImage: `url("${sheet}")`, backgroundPosition: `${column * 50}% ${row * 50}%` }} /></span>;
}
