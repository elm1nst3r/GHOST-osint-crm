// A platform's symbol, or an @ for one we have none for. Decorative: the
// platform's name is always written next to it or in the title.
import { AtSign } from 'lucide-react';
import { PLATFORM_ICONS } from '../../utils/platformIcons';

const PlatformIcon = ({ platform, className = 'w-4 h-4' }) => {
  const d = Object.hasOwn(PLATFORM_ICONS, platform || '') ? PLATFORM_ICONS[platform] : null;
  if (!d) return <AtSign className={className} />;
  return <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" data-platform={platform} className={className}><path d={d} /></svg>;
};

export default PlatformIcon;
