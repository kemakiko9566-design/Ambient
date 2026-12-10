import { useSyncExternalStore } from 'react';
import type { DockFrame } from './docking';
let sleeping = false;
const listeners = new Set<() => void>();
export function renderDockFrame(frame: DockFrame, native: boolean) {
  const host = document.querySelector<HTMLElement>('main');
  if (host) {
    host.classList.add('docking-ready');
    host.dataset.dock = frame.mode;
    host.style.setProperty('--dock-width', `${frame.rect.width / frame.scale}px`);
    host.style.setProperty('--dock-height', `${frame.fullHeight / frame.scale}px`);
    host.style.setProperty('--dock-offset', `${-frame.offset / frame.scale}px`);
    if (!native) {
      host.style.setProperty('--dock-x', `${frame.rect.x}px`);
      host.style.setProperty('--dock-y', `${frame.rect.y}px`);
      host.style.setProperty('--dock-visible-height', `${frame.rect.height}px`);
    }
    host.classList.toggle('dock-sleeping', frame.sleeping);
    host.classList.toggle('dock-dragging', frame.dragging);
  }
  if (sleeping !== frame.sleeping) { sleeping = frame.sleeping; for (const listener of listeners) listener(); }
}
export function useDockSleeping() {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => sleeping);
}
