import { useSyncExternalStore } from 'react';
import type { DockFrame } from './docking';
import { CAPSULE, dockMotion, smooth } from './dockMotion';
let sleeping = false;
const listeners = new Set<() => void>();
export function renderDockFrame(frame: DockFrame, native: boolean) {
  const host = document.querySelector<HTMLElement>('main');
  if (host) {
    host.classList.add('docking-ready');
    host.dataset.dock = frame.mode;
    host.style.setProperty('--dock-width', `${(frame.fullWidth ?? frame.rect.width) / frame.scale}px`);
    host.style.setProperty('--dock-height', `${frame.fullHeight / frame.scale}px`);
    host.style.setProperty('--dock-offset', `${-frame.offset / frame.scale}px`);
    if (!native) {
      host.style.setProperty('--dock-x', `${frame.rect.x}px`);
      host.style.setProperty('--dock-y', `${frame.rect.y}px`);
      host.style.setProperty('--dock-visible-height', `${frame.rect.height}px`);
      host.style.setProperty('--dock-visible-width', `${frame.rect.width}px`);
    }
    host.classList.toggle('dock-sleeping', frame.sleeping);
    host.classList.toggle('dock-dragging', frame.dragging);
    const motion = frame.motion ?? dockMotion(frame.rect.width, frame.fullHeight, frame.sleeping ? 1 : 0, frame.scale);
    const edgeActive = frame.sleeping || (frame.mode === 'hidden' && motion.handle > .01);
    host.classList.toggle('dock-edge-active', edgeActive);
    const trigger = host.querySelector<HTMLButtonElement>('.dock-trigger');
    if (trigger) trigger.tabIndex = edgeActive ? 0 : -1;
    const width = frame.rect.width / frame.scale, height = frame.rect.height / frame.scale;
    const w = motion.width / frame.scale, h = motion.height / frame.scale, y = motion.y / frame.scale;
    const layoutWidth = (frame.fullWidth ?? frame.rect.width) / frame.scale;
    host.style.setProperty('--dock-left', `${(width - layoutWidth) / 2}px`);
    host.style.setProperty('--dock-offset', `${y}px`);
    const expansionOpacity = layoutWidth > CAPSULE.width ? smooth(.08, .8, (w - CAPSULE.width) / (layoutWidth - CAPSULE.width)) : 1;
    host.style.setProperty('--dock-alpha', `${motion.content * (frame.layoutOpacity ?? (motion.progress > 0 ? 1 : expansionOpacity))}`);
    host.style.setProperty('--dock-details', `${motion.detail}`);
    const svg = host.querySelector<SVGElement>('.dock-outline');
    if (svg) {
      svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      const left = (width - w) / 2, radius = Math.min(h / 2, w / 2, layoutWidth > CAPSULE.width ? 24 : 18);
      const d = `M${left + radius} ${y}H${left + w - radius}Q${left + w} ${y} ${left + w} ${y + radius}V${y + h - radius}Q${left + w} ${y + h} ${left + w - radius} ${y + h}H${left + radius}Q${left} ${y + h} ${left} ${y + h - radius}V${y + radius}Q${left} ${y} ${left + radius} ${y}Z`;
      const body = svg.querySelector('.dock-body-outline')!;
      body.setAttribute('d', d); body.setAttribute('opacity', String(motion.silhouette));
      if (motion.progress > .4 && motion.progress < .98) body.setAttribute('filter', 'url(#ambient-dock-goo)'); else body.removeAttribute('filter');
      const center = width / 2, radiusX = 14 + 51 * motion.ripple, depth = 4 * Math.sin(Math.PI * motion.ripple);
      const ripplePath = `M${center - radiusX} 1Q${center - radiusX / 2} ${depth + 1} ${center} ${depth / 2 + 1}Q${center + radiusX / 2} ${depth + 1} ${center + radiusX} 1`;
      const ripple = svg.querySelector('.dock-ripple')!;
      ripple.setAttribute('d', ripplePath); ripple.setAttribute('opacity', String(Math.sin(Math.PI * motion.ripple) * .45));
      const pool = svg.querySelector('.dock-ripple-fill')!;
      pool.setAttribute('d', `${ripplePath}Z`); pool.setAttribute('opacity', String(Math.sin(Math.PI * motion.ripple) * .7));
      const line = svg.querySelector('.dock-line')!, lineWidth = 6 + 24 * motion.handle;
      line.setAttribute('x', String(center - lineWidth / 2)); line.setAttribute('width', String(lineWidth)); line.setAttribute('opacity', String(motion.handle));
    }
  }
  if (sleeping !== frame.sleeping) { sleeping = frame.sleeping; for (const listener of listeners) listener(); }
}
export function useDockSleeping() {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => sleeping);
}
