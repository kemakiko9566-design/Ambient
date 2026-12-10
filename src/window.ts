import { isTauri } from '@tauri-apps/api/core';
import { PhysicalSize, PhysicalPosition } from '@tauri-apps/api/dpi';
import { availableMonitors, cursorPosition, getCurrentWindow, primaryMonitor } from '@tauri-apps/api/window';
import { useAmbient } from './store';
import type { IslandMode } from './types';
import { DockingController, readDockMemory } from './docking';
import type { DockFrame, DockMonitor, Point } from './docking';
import { renderDockFrame } from './dockingView';
import { CAPSULE } from './dockMotion';

const sizes: Record<IslandMode, [number, number]> = { collapsed: [CAPSULE.width, CAPSULE.height], expanded: [420, 540] };
const memoryKey = 'ambient-window-position-v1';
let controller: DockingController | null = null;
let initialization: Promise<void> | null = null;
let serial = Promise.resolve();
let requested: DockFrame | null = null;
let applying: Promise<void> | null = null;
let prepared: Promise<Point> | null = null;
let gesture = Promise.resolve();
let pendingCursor: Promise<Point> | null = null;
let moving = false;
let removeEnvironmentListeners: (() => void) | null = null;
let lastRect: DockFrame['rect'] | null = null;
let lastApplied: DockFrame | null = null;
let writeFailure = false;
let nativeFailures = 0;
let hoverRevision = 0;
let effectiveTop: boolean | null = null;

async function monitors(): Promise<DockMonitor[]> {
  if (!isTauri()) return [{ scale: 1, bounds: { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight }, work: { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight } }];
  const [all, primary] = await Promise.all([availableMonitors(), primaryMonitor()]);
  const values = all.length ? all : primary ? [primary] : [];
  const ordered = primary ? [...values.filter((m) => m.position.x === primary.position.x && m.position.y === primary.position.y), ...values.filter((m) => m.position.x !== primary.position.x || m.position.y !== primary.position.y)] : values;
  return ordered.map((m) => ({ name: m.name ?? undefined, scale: m.scaleFactor,
    bounds: { ...m.position, ...m.size }, work: { ...m.workArea.position, ...m.workArea.size } }));
}

function apply(frame: DockFrame) {
  requested = frame;
  if (applying) return;
  applying = (async () => {
    while (requested) {
      const next = requested; requested = null;
      if (isTauri()) {
        const win = getCurrentWindow();
        // Keep the tiny edge target reachable; free floating restores the user's preference.
        const top = next.mode === 'hidden' || useAmbient.getState().alwaysOnTop;
        if (top !== effectiveTop) { await win.setAlwaysOnTop(top); effectiveTop = top; }
        const position = async () => {
          if (!lastRect || lastRect.x !== next.rect.x || lastRect.y !== next.rect.y) await win.setPosition(new PhysicalPosition(next.rect.x, next.rect.y));
        };
        const size = async () => {
          if (!lastRect || lastRect.width !== next.rect.width || lastRect.height !== next.rect.height) await win.setSize(new PhysicalSize(next.rect.width, next.rect.height));
        };
        // Keep cursor/work area/viewport in physical pixels on mixed-DPI displays.
        if (lastRect && next.rect.height > lastRect.height) { await size(); await position(); }
        else { await position(); await size(); }
      }
      lastRect = next.rect; lastApplied = next;
      renderDockFrame(next, isTauri());
    }
  })().catch(() => {
    nativeFailures++;
    requested = null; controller?.dispose(); controller = null;
    if (!writeFailure) { writeFailure = true; void recoverWindow().catch(() => {}).finally(() => { writeFailure = false; }); }
    useAmbient.getState().set({ error: '窗口位置调整失败，已尝试恢复可见位置。' });
  }).finally(() => { applying = null; if (requested) apply(requested); });
}
async function recoverWindow() {
  const displays = await monitors();
  if (!displays.length) return;
  const m = displays[0], [w, h] = sizes[useAmbient.getState().mode];
  const frame: DockFrame = { rect: { x: Math.round(m.work.x + (m.work.width - w * m.scale) / 2), y: m.work.y + Math.round(16 * m.scale), width: Math.min(Math.round(w * m.scale), m.work.width), height: Math.min(Math.round(h * m.scale), m.work.height) }, offset: 0, fullHeight: Math.min(Math.round(h * m.scale), m.work.height), scale: m.scale, mode: 'floating', sleeping: false, dragging: false };
  if (isTauri()) {
    const win = getCurrentWindow();
    await win.setSize(new PhysicalSize(frame.rect.width, frame.rect.height));
    await win.setPosition(new PhysicalPosition(frame.rect.x, frame.rect.y)); await win.show();
  }
  lastRect = frame.rect; lastApplied = frame; renderDockFrame(frame, isTauri());
  controller = createController(displays, null); controller.resize(w, h);
}
function createController(displays: DockMonitor[], memory: ReturnType<typeof readDockMemory>) {
  return new DockingController({ apply,
    save: (value) => { try { localStorage.setItem(memoryKey, JSON.stringify(value)); } catch { /* Position memory must not prevent playback. */ } },
    now: () => performance.now(), raf: (callback) => requestAnimationFrame(callback), cancelRaf: (id) => cancelAnimationFrame(id),
    later: (callback, delay) => setTimeout(callback, delay), cancelLater: (id) => clearTimeout(id),
  }, displays, memory);
}
export function initializeWindow() {
  if (initialization) return initialization;
  initialization = (async () => {
    const displays = await monitors();
    let memory = null;
    try { memory = readDockMemory(JSON.parse(localStorage.getItem(memoryKey) ?? 'null')); } catch { /* Corrupt memory falls back to the primary work area. */ }
    controller = createController(displays, memory);
    controller.resize(...sizes[useAmbient.getState().mode]);
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const reduced = () => controller?.setReduced(media.matches || useAmbient.getState().reducedMotion);
    reduced(); media.addEventListener('change', reduced);
    const unsubscribe = useAmbient.subscribe(reduced);
    const refresh = () => { void monitors().then((values) => { if (!lastApplied?.dragging) controller?.refresh(values); }).catch(() => {}); };
    // Native viewport animation emits resize events: only the browser viewport uses them.
    if (!isTauri()) window.addEventListener('resize', refresh);
    window.addEventListener('focus', refresh);
    const nativeScale = isTauri() ? await getCurrentWindow().onScaleChanged(() => refresh()) : () => {};
    removeEnvironmentListeners = () => { media.removeEventListener('change', reduced); unsubscribe(); window.removeEventListener('resize', refresh); window.removeEventListener('focus', refresh); nativeScale(); };
    if (isTauri()) {
      const win = getCurrentWindow();
      await applying; await win.show();
    }
  })().catch(async (error) => {
    initialization = null;
    if (isTauri()) { const win = getCurrentWindow(); await win.setSize(new PhysicalSize(...sizes.collapsed)).catch(() => {}); await win.show().catch(() => {}); }
    throw error;
  });
  return initialization;
}
export function changeMode(mode: IslandMode) {
  serial = serial.catch(() => {}).then(async () => {
    await initializeWindow(); const before = nativeFailures;
    controller?.resize(...sizes[mode]); await applying;
    if (nativeFailures === before) useAmbient.getState().set({ mode });
  }).catch(() => useAmbient.getState().set({ error: '窗口尺寸调整失败，请重试。' }));
  return serial;
}
export function prepareWindowDrag(point: Point, localPoint?: Point) {
  // Capture the pointer-down origin synchronously. A delayed cursorPosition IPC may
  // otherwise return the pointer-up position during a quick native drag.
  const frame = lastApplied;
  prepared = isTauri() && localPoint && frame
    ? Promise.resolve({ x: frame.rect.x + localPoint.x * frame.scale, y: frame.rect.y + localPoint.y * frame.scale })
    : isTauri() ? cursorPosition() : Promise.resolve(point);
  void prepared.catch(() => {});
}
export function dragWindow(point: Point = { x: 0, y: 0 }) {
  const start = prepared ?? (isTauri() ? cursorPosition() : Promise.resolve(point)); prepared = null;
  gesture = gesture.catch(() => {}).then(async () => {
    await initializeWindow(); controller?.refresh(await monitors()); controller?.begin(await start);
  });
  return gesture;
}
export function moveWindowDrag(point: Point) {
  // Sample at the input event, not after queued native writes or pointer release.
  pendingCursor = isTauri() ? cursorPosition() : Promise.resolve(point);
  void pendingCursor.catch(() => {});
  if (moving) return gesture;
  moving = true;
  gesture = gesture.catch(() => {}).then(async () => {
    while (pendingCursor) {
      const next = pendingCursor; pendingCursor = null;
      controller?.move(await next);
    }
  }).finally(() => { moving = false; });
  return gesture;
}
export function finishWindowDrag(cancelled = false) {
  gesture = gesture.catch(() => {}).then(() => controller?.end(cancelled)); return gesture;
}
export function enterWindowEdge() {
  const revision = ++hoverRevision;
  if (!isTauri()) { controller?.enter(); return; }
  // A disconnected display can relocate an unfocused hidden window without a DPI event.
  // Refresh at the edge before revealing; no background monitor polling is needed.
  void monitors().then((values) => {
    if (revision !== hoverRevision) return;
    controller?.refresh(values); controller?.enter();
  }).catch(() => {});
}
export function revealWindowEdge() { hoverRevision++; controller?.reveal(); }
export function leaveWindowEdge() {
  if (document.querySelector('[role="dialog"]') || document.activeElement?.matches('input, textarea, select')) return;
  hoverRevision++;
  controller?.leave();
}
export async function setAlwaysOnTop(value: boolean) {
  try {
    if (isTauri()) {
      const top = value || lastApplied?.mode === 'hidden';
      await getCurrentWindow().setAlwaysOnTop(top); effectiveTop = top;
    }
    useAmbient.getState().set({ alwaysOnTop: value });
  }
  catch { useAmbient.getState().set({ error: '置顶设置失败，请重试。' }); }
}
export function disposeWindowDocking() {
  hoverRevision++;
  controller?.dispose(); controller = null; removeEnvironmentListeners?.(); removeEnvironmentListeners = null; initialization = null;
}
if (import.meta.hot) import.meta.hot.dispose(disposeWindowDocking);
