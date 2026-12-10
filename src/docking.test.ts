import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DockingController, DOCK, readDockMemory } from './docking';
import type { DockFrame, DockMemory, DockMonitor } from './docking';
const main: DockMonitor = { scale: 1, bounds: { x: 0, y: 0, width: 1200, height: 900 }, work: { x: 0, y: 0, width: 1200, height: 860 } };
let frames: DockFrame[], memories: DockMemory[], rafs: Map<number, FrameRequestCallback>, id: number, now: number, controller: DockingController;
function tick(time: number) { now = time; const callbacks = [...rafs.values()]; rafs.clear(); callbacks.forEach((callback) => callback(time)); }
function current() { return frames.at(-1)!; }
function setup(monitors = [main], memory?: DockMemory) {
  controller = new DockingController({ apply: (frame) => frames.push(frame), save: (value) => memories.push(value),
    now: () => now, raf: (callback) => { rafs.set(++id, callback); return id; }, cancelRaf: (key) => { rafs.delete(key); },
    later: (callback, delay) => setTimeout(callback, delay), cancelLater: clearTimeout,
  }, monitors, memory);
  return controller;
}
function hide() {
  const p = current().rect;
  controller.begin({ x: p.x + 20, y: p.y + 20 });
  controller.move({ x: p.x + 20, y: main.work.y });
  controller.end(); tick(now + 200);
  controller.leave();
}
beforeEach(() => { vi.useFakeTimers(); frames = []; memories = []; rafs = new Map(); id = 0; now = 0; setup(); });
afterEach(() => { controller.dispose(); vi.useRealTimers(); });
describe('edge docking interaction', () => {
  it('completes free → snap → hide → reveal → free without changing playback layout', () => {
    controller.begin({ x: 500, y: 36 }); controller.move({ x: 500, y: 25 }); controller.end(); tick(200);
    expect(current().mode).toBe('snapped'); expect(current().rect.y).toBe(0); expect(current().rect.height).toBe(54);
    hide(); expect(current().mode).toBe('hidden'); expect(current().rect.height).toBe(DOCK.strip); expect(current().sleeping).toBe(true);
    controller.enter(); vi.advanceTimersByTime(DOCK.enter); tick(now + 200);
    expect(current().rect.height).toBe(54); expect(current().sleeping).toBe(false);
    controller.begin({ x: 500, y: 20 }); controller.move({ x: 500, y: 90 }); controller.end(); tick(now + 200);
    expect(current().mode).toBe('floating'); expect(current().rect.y).toBeGreaterThan(28);
    expect(memories.at(-1)?.mode).toBe('floating');
  });
  it('uses hysteresis rather than toggling at a single edge threshold', () => {
    controller.begin({ x: 500, y: 36 });
    controller.move({ x: 500, y: 30 }); expect(current().mode).toBe('snapped');
    controller.move({ x: 500, y: 45 }); expect(current().mode).toBe('snapped');
    controller.move({ x: 500, y: 50 }); expect(current().mode).toBe('floating');
  });
  it('shrinks continuously while pushing upward and settles to a tiny native rectangle', () => {
    controller.begin({ x: 500, y: 36 });
    controller.move({ x: 500, y: 14 }); const partial = current().rect.height;
    controller.move({ x: 500, y: 0 }); expect(current().rect.height).toBeLessThan(partial);
    controller.end(); tick(100);
    expect(current().rect.height).toBeGreaterThan(5); expect(current().rect.height).toBeLessThan(partial);
    tick(200); expect(current().rect.height).toBe(5); expect(rafs.size).toBe(0);
  });
  it('ignores brief edge passes and cancels a pending retraction on return', () => {
    hide(); controller.enter(); vi.advanceTimersByTime(100); controller.leave(); vi.advanceTimersByTime(100);
    expect(current().sleeping).toBe(true);
    controller.enter(); vi.advanceTimersByTime(180); tick(now + 200);
    controller.leave(); vi.advanceTimersByTime(400); controller.enter(); vi.advanceTimersByTime(400); tick(now + 200);
    expect(current().rect.height).toBe(54);
  });
  it('reverses an in-flight retraction from the actual current position', () => {
    hide(); controller.enter(); vi.advanceTimersByTime(180); tick(now + 200);
    controller.leave(); vi.advanceTimersByTime(550); tick(now + 100);
    const middle = current().rect.height;
    controller.enter(); expect(current().rect.height).toBe(middle); tick(now + 100);
    expect(current().rect.height).toBeGreaterThan(middle); tick(now + 100);
    expect(current().rect.height).toBe(54);
  });
  it('does not immediately reveal an intentionally hidden window under the release cursor', () => {
    const p = current().rect; controller.begin({ x: p.x, y: p.y + 20 }); controller.move({ x: p.x, y: 0 }); controller.end(); tick(200);
    controller.enter(); vi.advanceTimersByTime(500); tick(700); expect(current().sleeping).toBe(true);
    controller.leave(); controller.enter(); vi.advanceTimersByTime(180); tick(900); expect(current().sleeping).toBe(false);
  });
  it('cancels a drag visibly and stops all work on disposal', () => {
    controller.begin({ x: 500, y: 36 }); controller.move({ x: 500, y: 0 }); controller.end(true); tick(200);
    expect(current().mode).toBe('snapped'); expect(current().rect.height).toBe(54);
    hide(); controller.enter(); controller.dispose(); vi.advanceTimersByTime(1000);
    expect(rafs.size).toBe(0);
  });
  it('does not run animation loops when reduced motion is selected', () => {
    controller.setReduced(true); controller.begin({ x: 500, y: 36 }); controller.move({ x: 500, y: 0 }); controller.end();
    expect(current().sleeping).toBe(true); expect(rafs.size).toBe(0);
  });
});
describe('display and position recovery', () => {
  it('keeps the trigger below a top taskbar and inside side/bottom work area boundaries', () => {
    const display = { ...main, work: { x: 48, y: 40, width: 1152, height: 820 } };
    setup([display]); controller.begin({ x: 550, y: 76 }); controller.move({ x: 550, y: 40 }); controller.end(); tick(200);
    expect(current().rect.y).toBe(40); expect(current().rect.height).toBe(5);
    controller.begin({ x: 550, y: 42 }); controller.move({ x: -500, y: 2000 }); controller.end(); tick(400);
    expect(current().rect.x).toBe(48); expect(current().rect.y + current().rect.height).toBeLessThanOrEqual(860);
  });
  it('scales thresholds and the strip when moving to a negative-coordinate second display', () => {
    const second: DockMonitor = { scale: 1.5, bounds: { x: -1800, y: -100, width: 1800, height: 1350 }, work: { x: -1800, y: -60, width: 1800, height: 1270 } };
    setup([main, second]); controller.begin({ x: 500, y: 36 }); controller.move({ x: -900, y: -60 }); controller.end(); tick(200);
    expect(current().scale).toBe(1.5); expect(current().rect.width).toBe(360); expect(current().rect.height).toBe(8); expect(current().rect.y).toBe(-60);
  });
  it('restores a hidden dock without saving the clipped viewport as its full size', () => {
    hide(); const saved = memories.at(-1)!; setup([main], saved);
    expect(current().sleeping).toBe(true); expect(current().fullHeight).toBe(54);
    controller.resize(420, 540); expect(current().rect.height).toBe(5); expect(current().fullHeight).toBe(540);
    controller.enter(); vi.advanceTimersByTime(180); tick(400); expect(current().rect.height).toBe(540);
  });
  it('recovers invalid/offscreen memory and a disconnected display', () => {
    expect(readDockMemory({ version: 1, mode: 'hidden', x: NaN })).toBeNull();
    setup([main], { version: 1, mode: 'floating', x: -10000, y: 20000, monitor: main.bounds, scale: 1 });
    expect(current().rect.x).toBe(0); expect(current().rect.y).toBe(806);
    setup([main], { version: 1, mode: 'hidden', x: -1000, y: 0, monitor: { x: -1200, y: 0, width: 1200, height: 900 }, scale: 1 });
    expect(current().mode).toBe('floating'); expect(current().rect.y).toBe(16);
  });
  it('handles display removal and does not interrupt animation for unchanged topology', () => {
    hide(); controller.enter(); vi.advanceTimersByTime(180); tick(300);
    const partial = current().rect.height; controller.refresh([main]); expect(current().rect.height).toBe(partial);
    controller.refresh([{ scale: 2, bounds: { x: 1200, y: 0, width: 2400, height: 1800 }, work: { x: 1200, y: 0, width: 2400, height: 1720 } }]);
    expect(current().mode).toBe('floating'); expect(current().rect.width).toBe(480); expect(rafs.size).toBe(0);
  });
});
