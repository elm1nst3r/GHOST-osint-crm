import { test, expect } from 'vitest';
import { PLATFORMS, platformFor } from './platforms';
import { PLATFORM_ICONS } from './platformIcons';

test('every platform GHOST recognises has a symbol, and nothing else does', () => {
  expect(Object.keys(PLATFORM_ICONS).sort()).toEqual(PLATFORMS.map((p) => p.id).sort());
});

test('a platform is found by its id and by the name GHOST shows', () => {
  for (const p of PLATFORMS) expect([platformFor(p.id)?.id, platformFor(p.name)?.id]).toEqual([p.id, p.id]);
});
