// Festive snow + its switch in Settings → Appearance, in a real Chromium.
import { render } from 'vitest-browser-react';
import { vi, beforeEach, afterEach, test, expect } from 'vitest';
import '../../index.css';
import '../../i18n';
import { ThemeProvider } from '../../contexts/ThemeContext';
import AppearanceTab from '../settings/AppearanceTab';
import FestiveSnow from './FestiveSnow';

const snow = () => document.querySelector('[data-testid="festive-snow"]');

beforeEach(() => {
  localStorage.removeItem('ghost-appearance');
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 15, 10) });
});
afterEach(() => vi.useRealTimers());

const screen = () => render(
  <ThemeProvider>
    <FestiveSnow />
    <AppearanceTab />
  </ThemeProvider>,
);

test('snows in December until switched off, and remembers it', async () => {
  const s = await screen();
  await expect.poll(snow).not.toBeNull();
  const toggle = s.getByRole('switch', { name: 'Festive season' });
  await expect.element(toggle).toHaveAttribute('aria-checked', 'true');

  await toggle.click();
  await expect.element(toggle).toHaveAttribute('aria-checked', 'false');
  expect(snow()).toBeNull();
  expect(JSON.parse(localStorage.getItem('ghost-appearance')).festive).toBe(false);

  await toggle.click();
  await expect.poll(snow).not.toBeNull();
});

test('no snow out of season', async () => {
  vi.setSystemTime(new Date(2027, 6, 1));
  const s = await screen();
  await expect.element(s.getByRole('switch', { name: 'Festive season' })).toBeVisible();
  expect(snow()).toBeNull();
});
