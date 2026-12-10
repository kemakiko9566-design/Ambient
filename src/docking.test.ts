import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DockingController, DOCK, readDockMemory } from './docking';
import type { DockFrame, DockMemory, DockMonitor } from './docking';
const main: DockMonitor = { scale: 1, bounds: { x: 0, y: 0, width: 1200, height: 900 }, work: { x: 0, y: 0, width: 1200, height: 860 } };
let frames: DockFrame[], memories: DockMemory[], rafs: Map<number, FrameRequestCallback>, id: number, now: number, controller: DockingController;
function tick(ms = 16) { now += ms; const callbacks = [...rafs.values()]; rafs.clear(); callbacks.forEach(callback => callback(now)); }
function settle() { for (let i = 0; i < 90; i++) tick(); }
const current = () => frames.at(-1)!;
function setup(monitors = [main], memory?: DockMemory) {
  controller?.dispose();
  controller = new DockingController({ apply: frame => frames.push(frame), save: value => memories.push(value),
    now: () => now, raf: callback => { rafs.set(++id, callback); return id; }, cancelRaf: key => { rafs.delete(key); },
    later: (callback, delay) => setTimeout(callback, delay), cancelLater: clearTimeout,
  }, monitors, memory);
  return controller;
}
function drag(top: number, x?: number) {
  const p = current().rect;
  controller.begin({ x: p.x + p.width / 2, y: p.y + 20 });
  controller.move({ x: x ?? p.x + p.width / 2, y: top + 20 });
}
function hide() { drag(-10); controller.end(); settle(); }
beforeEach(() => { vi.useFakeTimers(); frames = []; memories = []; rafs = new Map(); id = now = 0; setup(); });
afterEach(() => { controller.dispose(); vi.useRealTimers(); });
describe('water-drop docking', () => {
  it('starts with a clean, small, centered magnetic capsule', () => {
    expect(current().mode).toBe('snapped'); expect(current().rect).toEqual({ x: 524, y: 0, width: 152, height: 36 });
    expect(current().motion).toMatchObject({ progress: 0, ripple: 0, handle: 0 }); expect(rafs.size).toBe(0);
  });
  it('supports free dragging and magnetic hysteresis without changing playback layout', () => {
    drag(40, 700); controller.end(); settle(); expect(current().mode).toBe('floating'); expect(current().rect.y).toBe(40);
    drag(9); expect(current().mode).toBe('snapped');
    controller.move({ x: 700, y: 20 + 16 }); expect(current().mode).toBe('snapped');
    controller.move({ x: 700, y: 20 + 21 }); expect(current().mode).toBe('floating');
    controller.end(); settle(); expect(current().fullWidth).toBe(152);
  });
  it('only starts contraction inside the edge, then forms a drop before the ripple and line', () => {
    drag(4); settle(); expect(current().motion?.progress).toBe(0);
    controller.move({ x: 600, y: 12 }); controller.end();
    let drop = false, ripple = false;
    for (let i = 0; i < 90; i++) {
      tick(); const f = current(), m = f.motion!;
      if (m.width < 150) { drop = true; expect(m.content).toBe(0); }
      if (m.ripple > .1 && m.ripple < .99) { ripple = true; expect(m.y).toBeLessThan(0); }
      if (Math.sin(Math.PI * m.ripple) > .08) expect(f.rect.width).toBeGreaterThanOrEqual(Math.floor(28 + 102 * m.ripple));
      if (m.handle > .1) expect(m.silhouette).toBeLessThan(.5);
      expect(f.rect.y).toBe(0); expect(f.rect.height).toBeGreaterThanOrEqual(5);
    }
    expect(drop && ripple).toBe(true); expect(current().rect).toMatchObject({ width: 40, height: 5 });
    expect(current().motion).toMatchObject({ width: 36, height: 32, content: 0, silhouette: 0, handle: 1 });
    expect(current().sleeping).toBe(true); expect(rafs.size).toBe(0);
  });
  it('keeps expanded intent independent and restores the original full panel', () => {
    controller.resize(420, 540); settle(); expect(current().rect).toMatchObject({ width: 420, height: 540 });
    hide(); expect(current().fullWidth).toBe(420); expect(current().fullHeight).toBe(540);
    controller.reveal(); settle(); expect(current().rect).toMatchObject({ width: 420, height: 540 });
    expect(current().mode).toBe('snapped'); expect(current().motion?.ripple).toBe(0);
    controller.resize(152, 36); settle(); expect(current().rect).toEqual({ x: 524, y: 0, width: 152, height: 36 });
  });
  it('preserves current shape on fast reversals and does not reset animation progress', () => {
    controller.resize(420, 540); settle();
    for (let pass = 0; pass < 10; pass++) {
      drag(-10); for (let i = 0; i < 7; i++) tick();
      const before = current().motion!;
      controller.move({ x: 600, y: 40 });
      expect(current().motion?.width).toBe(before.width); expect(current().motion?.progress).toBe(before.progress);
      controller.end(); settle(); expect(current().motion?.progress).toBe(0); expect(current().fullHeight).toBe(540);
      expect(current().rect.height).toBe(540);
    }
  });
  it('delays accidental hover reveal, reverses retraction and does not reveal under release cursor', () => {
    hide(); controller.enter(); vi.advanceTimersByTime(500); settle(); expect(current().sleeping).toBe(true);
    controller.leave(); controller.enter(); vi.advanceTimersByTime(100); controller.leave(); expect(current().sleeping).toBe(true);
    controller.enter(); vi.advanceTimersByTime(DOCK.enter); settle(); expect(current().rect.height).toBe(36);
    controller.leave(); vi.advanceTimersByTime(DOCK.leave); for (let i = 0; i < 7; i++) tick();
    const m = current().motion!; controller.enter(); expect(current().motion?.progress).toBe(m.progress);
    settle(); expect(current().rect.height).toBe(36);
  });
  it('cancels hidden drags visibly and leaves no timers or animation after disposal', () => {
    drag(-10); controller.end(true); settle(); expect(current().mode).toBe('snapped'); expect(current().rect.height).toBe(36);
    hide(); controller.enter(); controller.dispose(); vi.advanceTimersByTime(2000); expect(rafs.size).toBe(0);
  });
  it('uses static endpoints without animation loops under reduced motion', () => {
    controller.setReduced(true); drag(-10); controller.end(); expect(current().sleeping).toBe(true); expect(rafs.size).toBe(0);
    controller.reveal(); expect(current().rect.height).toBe(36); expect(rafs.size).toBe(0);
  });
  it('does not flash content when hide reverses an unfinished panel expansion', () => {
    controller.resize(420, 540); tick(); tick();
    const alpha = current().layoutOpacity;
    drag(-10); expect(current().layoutOpacity).toBe(alpha);
    expect(current().motion?.progress).toBe(0);
    tick(); const partial = current();
    controller.move({ x: 600, y: 50 }); expect(current().layoutOpacity).toBe(partial.layoutOpacity);
    expect(current().motion?.progress).toBe(partial.motion?.progress);
    controller.end(); settle(); expect(current().layoutOpacity).toBe(1);
  });
});
describe('native geometry, memory and displays', () => {
  it('keeps the real input viewport below a top taskbar and inside the work area', () => {
    const m = { ...main, work: { x: 48, y: 40, width: 1152, height: 820 } }; setup([m]);
    drag(25); controller.end(); settle(); expect(current().rect.y).toBe(40); expect(current().rect.height).toBe(5);
    controller.reveal(); settle(); drag(2000, -500); controller.end(); settle();
    expect(current().rect.x).toBe(48); expect(current().rect.y + current().rect.height).toBeLessThanOrEqual(860);
  });
  it('uses physical positions and scales the tiny viewport on a negative-coordinate monitor', () => {
    const second: DockMonitor = { scale: 1.5, bounds: { x: -1800, y: -100, width: 1800, height: 1350 }, work: { x: -1800, y: -60, width: 1800, height: 1270 } };
    setup([main, second]); controller.begin({ x: 600, y: 20 }); controller.move({ x: -900, y: -60 }); controller.end(); settle();
    expect(current().scale).toBe(1.5); expect(current().rect).toMatchObject({ width: 60, height: 8, y: -60 });
    controller.reveal(); settle(); expect(current().rect).toMatchObject({ width: 228, height: 54, y: -60 });
  });
  it('restores hidden memory without treating the small input viewport as a layout size', () => {
    hide(); const memory = memories.at(-1)!; setup([main], memory);
    expect(current().sleeping).toBe(true); expect(current().fullHeight).toBe(36);
    controller.resize(420, 540); settle(); expect(current().rect.height).toBe(5); expect(current().fullHeight).toBe(540);
    controller.reveal(); settle(); expect(current().rect.height).toBe(540);
  });
  it('clamps bad memory and recovers removed displays without interrupting unchanged topology', () => {
    expect(readDockMemory({ version: 1, mode: 'hidden', x: NaN })).toBeNull();
    setup([main], { version: 1, mode: 'floating', x: -10000, y: 20000, monitor: main.bounds, scale: 1 });
    expect(current().rect.x).toBe(0); expect(current().rect.y).toBe(824);
    hide(); controller.reveal(); for (let i = 0; i < 7; i++) tick(); const progress = current().motion?.progress;
    controller.refresh([main]); expect(current().motion?.progress).toBe(progress);
    controller.refresh([{ scale: 2, bounds: { x: 1200, y: 0, width: 2400, height: 1800 }, work: { x: 1200, y: 0, width: 2400, height: 1720 } }]);
    expect(current().mode).toBe('floating'); expect(current().rect.width).toBe(304); expect(rafs.size).toBe(0);
  });
});
