// File: frontend/src/components/effects/FestiveSnow.jsx
//
// Shows the snow during the festive season (utils/season.js) unless switched
// off in Settings → Appearance. The drawing code loads only when it's shown.
import { Suspense, lazy } from 'react';
import { useTheme } from '../../contexts/ThemeContext';
import { isFestiveSeason } from '../../utils/season';

const Snowfall = lazy(() => import('./Snowfall'));

const FestiveSnow = () => {
  const { festive } = useTheme();
  if (!festive || !isFestiveSeason()) return null;
  return <Suspense fallback={null}><Snowfall /></Suspense>;
};

export default FestiveSnow;
