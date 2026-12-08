// File: frontend/src/components/effects/Snowfall.jsx
//
// Festive season decoration: a few small flakes drifting down and a thin layer
// of snow slowly building up along the bottom of the window (at most ~12 px).
// Purely decorative: hidden from assistive tech, ignores the pointer, sits
// below dialogs, draws nothing when the system asks for reduced motion, and
// stops with the tab (the browser pauses animation frames in background tabs).
import { useEffect, useRef } from 'react';

const COLUMN = 6;        // px per column of the snow layer
const MAX_DEPTH = 12;    // px, the deepest the snow gets
const MAX_FLAKES = 70;
const AREA_PER_FLAKE = 22000; // px² of window per flake (fewer on phones)

const isDark = () => document.documentElement.classList.contains('dark');

const Snowfall = () => {
  const canvas = useRef(null);

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const el = canvas.current;
    const ctx = el.getContext('2d');
    let width = 0; let height = 0;
    let flakes = [];
    let depth = new Float32Array(0); // snow depth per column
    let cap = new Float32Array(0);   // how deep each column may get (wavy top)
    let dark = isDark();

    const newFlake = (anywhere) => {
      const r = 0.8 + Math.random() * 1.8;
      return {
        x: Math.random() * width,
        y: anywhere ? Math.random() * height : -5 - Math.random() * 40,
        r,
        vy: 18 + r * 12 + Math.random() * 10, // px per second
        sway: 8 + Math.random() * 14,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.35 + Math.random() * 0.45,
      };
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth; height = window.innerHeight;
      el.width = Math.round(width * dpr); el.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const columns = Math.ceil(width / COLUMN) + 1;
      const old = depth;
      depth = new Float32Array(columns);
      cap = new Float32Array(columns);
      for (let i = 0; i < columns; i += 1) {
        // Gentle drifts: two slow waves, between 55% and 100% of the maximum.
        cap[i] = MAX_DEPTH * (0.775 + 0.15 * Math.sin(i / 9) + 0.075 * Math.sin(i / 3.7 + 1));
        // Starts as a light dusting, then builds to full depth in ~5 minutes.
        depth[i] = old.length ? old[Math.min(old.length - 1, Math.floor((i / columns) * old.length))] : cap[i] * 0.25;
      }
      const count = Math.min(MAX_FLAKES, Math.max(12, Math.round((width * height) / AREA_PER_FLAKE)));
      flakes = Array.from({ length: count }, (_, i) => flakes[i] || newFlake(true));
    };
    resize();
    window.addEventListener('resize', resize);
    const observer = new MutationObserver(() => { dark = isDark(); });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    // A landed flake adds a little snow where it fell, spread over neighbours.
    const settle = (x, r) => {
      const c = Math.round(x / COLUMN);
      for (let d = -2; d <= 2; d += 1) {
        const i = c + d;
        if (i < 0 || i >= depth.length) continue;
        const add = r * 0.8 * (1 - Math.abs(d) * 0.3);
        depth[i] = Math.min(cap[i], depth[i] + add);
      }
    };

    const surfaceAt = (x) => {
      const i = Math.max(0, Math.min(depth.length - 1, Math.round(x / COLUMN)));
      return height - depth[i];
    };

    const drawSnowLayer = () => {
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let i = 0; i < depth.length; i += 1) {
        // Smooth over neighbours so the surface reads as soft drifts.
        const a = depth[i - 1] ?? depth[i]; const b = depth[i]; const c = depth[i + 1] ?? depth[i];
        ctx.lineTo(i * COLUMN, height - (a + 2 * b + c) / 4);
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.shadowColor = dark ? 'rgb(255 255 255 / 0.15)' : 'rgb(71 85 105 / 0.35)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = -1;
      ctx.fillStyle = dark ? 'rgb(226 232 240 / 0.85)' : 'rgb(255 255 255 / 0.95)';
      ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    };

    let frame; let last = 0;
    const draw = (time) => {
      frame = requestAnimationFrame(draw);
      if (time - last < 33) return; // ~30 fps is plenty for snow
      const dt = Math.min((time - last) / 1000, 0.1); // a paused tab doesn't jump
      last = time;
      ctx.clearRect(0, 0, width, height);
      const flakeColour = dark ? '255 255 255' : '148 163 184';
      flakes.forEach((f, i) => {
        f.y += f.vy * dt;
        f.phase += dt * 0.8;
        const x = f.x + Math.sin(f.phase) * f.sway;
        if (f.y + f.r >= surfaceAt(x)) {
          settle(x, f.r);
          flakes[i] = newFlake(false);
          return;
        }
        ctx.beginPath();
        ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgb(${flakeColour} / ${f.alpha})`;
        ctx.fill();
      });
      drawSnowLayer();
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      observer.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvas}
      aria-hidden="true"
      data-volatile
      data-testid="festive-snow"
      className="fixed inset-0 w-full h-full pointer-events-none z-40"
    />
  );
};

export default Snowfall;
