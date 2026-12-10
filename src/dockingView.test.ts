import { afterEach, describe, expect, it } from 'vitest';
import { dockMotion } from './dockMotion';
import { renderDockFrame } from './dockingView';
import type { DockFrame } from './docking';
afterEach(() => { document.body.innerHTML = ''; });
function draw(progress: number, native = false) {
  const motion = dockMotion(420, 540, progress);
  const frame: DockFrame = { rect: { x: 400, y: 0, width: progress === 1 ? 40 : 420, height: progress === 1 ? 5 : 540 }, fullWidth: 420, fullHeight: 540, offset: -motion.y, scale: 1, mode: progress ? 'hidden' : 'snapped', dragging: false, sleeping: progress === 1, motion };
  renderDockFrame(frame, native); return document.querySelector('main')!;
}
function setup() {
  document.body.innerHTML = '<main><svg class="dock-outline"><path class="dock-body-outline"/><path class="dock-ripple-fill"/><path class="dock-ripple"/><rect class="dock-line"/></svg><section class="island expanded"></section></main>';
}
describe('shared DOM motion renderer', () => {
  it('keeps normal docking clean and full detail layouts at their unwarped dimensions', () => {
    setup(); const host = draw(0);
    expect(host.style.getPropertyValue('--dock-width')).toBe('420px');
    expect(host.style.getPropertyValue('--dock-height')).toBe('540px');
    expect(host.style.getPropertyValue('--dock-alpha')).toBe('1');
    expect(document.querySelector('.dock-body-outline')?.getAttribute('filter')).toBeNull();
    expect(document.querySelector('.dock-ripple')?.getAttribute('opacity')).toBe('0');
    expect(document.querySelector('.dock-line')?.getAttribute('opacity')).toBe('0');
  });
  it('fades content before the drop and leaves a small line inside the actual clipped viewport', () => {
    setup(); const host = draw(.7);
    expect(host.style.getPropertyValue('--dock-alpha')).toBe('0');
    expect(host.style.getPropertyValue('--dock-details')).toBe('0');
    draw(1);
    expect(document.querySelector('.dock-outline')?.getAttribute('viewBox')).toBe('0 0 40 5');
    expect(document.querySelector('.dock-body-outline')?.getAttribute('opacity')).toBe('0');
    expect(document.querySelector('.dock-line')?.getAttribute('width')).toBe('30');
    expect(document.querySelector('.dock-line')?.getAttribute('opacity')).toBe('1');
    expect(host.classList.contains('dock-sleeping')).toBe(true);
  });
  it('renders identical liquid contours in the browser and native WebView', () => {
    setup(); draw(.88); const browser = document.querySelector('svg')!.innerHTML;
    setup(); draw(.88, true); expect(document.querySelector('svg')!.innerHTML).toBe(browser);
  });
  it('makes the emerging edge line interactive before the animation has fully settled', () => {
    setup(); const trigger = document.createElement('button'); trigger.className = 'dock-trigger'; document.querySelector('main')!.append(trigger);
    const host = draw(.97);
    expect(host.classList.contains('dock-sleeping')).toBe(false);
    expect(host.classList.contains('dock-edge-active')).toBe(true); expect(trigger.tabIndex).toBe(0);
    draw(0); expect(host.classList.contains('dock-edge-active')).toBe(false); expect(trigger.tabIndex).toBe(-1);
  });
});
