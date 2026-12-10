import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ displayX: 0, displayScale: 1, cursor: { x: 500, y: 36 }, top: vi.fn(async (_top: boolean) => {}), size: vi.fn(async (_size: unknown) => {}), position: vi.fn(async (_position: unknown) => {}), show: vi.fn(async () => {}), scale: vi.fn(async (_handler: unknown) => () => {}) }));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => true }));
vi.mock('@tauri-apps/api/window', () => ({
  availableMonitors: async () => [{ name: 'Primary', scaleFactor: mocks.displayScale, position: { x: mocks.displayX, y: 0 }, size: { width: 1200, height: 900 }, workArea: { position: { x: mocks.displayX, y: 0 }, size: { width: 1200, height: 860 } } }],
  primaryMonitor: async () => null,
  cursorPosition: async () => ({ ...mocks.cursor }),
  getCurrentWindow: () => ({ setSize: mocks.size, setPosition: mocks.position, show: mocks.show, setAlwaysOnTop: mocks.top, onScaleChanged: mocks.scale }),
}));
let api: typeof import('./window');
async function settle() { for (let i = 0; i < 20; i++) await Promise.resolve(); }
beforeEach(async () => {
  vi.resetModules(); vi.clearAllMocks(); vi.useFakeTimers(); localStorage.clear();
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  document.body.innerHTML = '<main><div class="dock-viewport"><section class="island"></section></div></main>';
  mocks.displayX = 0; mocks.displayScale = 1; mocks.cursor = { x: 500, y: 36 }; api = await import('./window');
});
afterEach(() => { api.disposeWindowDocking(); document.body.innerHTML = ''; vi.useRealTimers(); vi.unstubAllGlobals(); });
describe('native docking bridge', () => {
  it('captures pointer-down before delayed native cursor sampling, with DPI conversion', async () => {
    mocks.displayScale = 1.5;
    await api.initializeWindow(); await settle();
    // The cursor IPC is already seeing the end of a very fast drag. The actual
    // pointer-down was 20 logical pixels below the top of the settled viewport.
    mocks.cursor = { x: 600, y: 0 };
    api.prepareWindowDrag({ x: 0, y: 0 }, { x: 76, y: 20 });
    await api.dragWindow(); await api.moveWindowDrag({ x: 0, y: 0 }); await api.finishWindowDrag(); await settle();
    expect(mocks.size.mock.calls.at(-1)?.[0]).toMatchObject({ width: 60, height: 8 });
    expect(document.querySelector('main')?.dataset.dock).toBe('hidden');
  });
  it('uses the drag input sample even when queued work finishes after the pointer has moved away', async () => {
    await api.initializeWindow(); await settle();
    api.prepareWindowDrag({ x: 0, y: 0 }); const start = api.dragWindow();
    mocks.cursor.y = 100; const move = api.moveWindowDrag({ x: 0, y: 0 }); const end = api.finishWindowDrag();
    mocks.cursor.y = 800;
    await Promise.all([start, move, end]); await settle();
    expect(mocks.position.mock.calls.at(-1)?.[0]).toMatchObject({ y: 64 });
  });
  it('keeps a hidden trigger reachable with pinning off and restores the preference after detaching', async () => {
    const { useAmbient } = await import('./store'); useAmbient.getState().set({ alwaysOnTop: false });
    await api.initializeWindow(); await settle(); expect(mocks.top.mock.calls.at(-1)?.[0]).toBe(false);
    api.prepareWindowDrag({ x: 0, y: 0 }); await api.dragWindow(); mocks.cursor.y = 0;
    await api.moveWindowDrag({ x: 0, y: 0 }); await api.finishWindowDrag(); await settle();
    expect(mocks.top.mock.calls.at(-1)?.[0]).toBe(true);
    await api.setAlwaysOnTop(false); expect(useAmbient.getState().alwaysOnTop).toBe(false);
    api.leaveWindowEdge(); api.enterWindowEdge(); await vi.advanceTimersByTimeAsync(180); await settle();
    mocks.cursor.y = 20; api.prepareWindowDrag({ x: 0, y: 0 }); await api.dragWindow(); mocks.cursor.y = 100;
    await api.moveWindowDrag({ x: 0, y: 0 }); await api.finishWindowDrag(); await settle();
    expect(mocks.top.mock.calls.at(-1)?.[0]).toBe(false); expect(useAmbient.getState().alwaysOnTop).toBe(false);
  });
  it('recovers a hidden window on edge entry after a display is disconnected without a DPI event', async () => {
    await api.initializeWindow(); await settle();
    api.prepareWindowDrag({ x: 0, y: 0 }); await api.dragWindow();
    mocks.cursor.y = 0; await api.moveWindowDrag({ x: 0, y: 0 }); await api.finishWindowDrag(); await settle();
    expect(mocks.size.mock.calls.at(-1)?.[0]).toMatchObject({ height: 5 });
    api.leaveWindowEdge(); mocks.displayX = 1200;
    api.enterWindowEdge(); await settle();
    expect(mocks.size.mock.calls.at(-1)?.[0]).toMatchObject({ height: 36 });
    expect(mocks.position.mock.calls.at(-1)?.[0]).toMatchObject({ x: 1724, y: 16 });
    expect(document.querySelector('main')?.dataset.dock).toBe('floating');
  });
  it('uses real native viewport changes and preserves playback through hide/reveal/layout changes', async () => {
    const { useAmbient } = await import('./store'); useAmbient.getState().set({ status: 'playing', mode: 'collapsed' });
    await api.initializeWindow(); await settle();
    api.prepareWindowDrag({ x: 0, y: 0 }); await api.dragWindow();
    mocks.cursor.y = 0; await api.moveWindowDrag({ x: 0, y: 0 }); await api.finishWindowDrag(); await settle();
    expect(mocks.size.mock.calls.at(-1)?.[0]).toMatchObject({ width: 40, height: 5 });
    expect(document.querySelector('main')?.classList.contains('dock-sleeping')).toBe(true);
    api.leaveWindowEdge(); api.enterWindowEdge(); await vi.advanceTimersByTimeAsync(180); await settle();
    expect(mocks.size.mock.calls.at(-1)?.[0]).toMatchObject({ width: 152, height: 36 });
    await api.changeMode('expanded'); await settle();
    expect(mocks.size.mock.calls.at(-1)?.[0]).toMatchObject({ width: 420, height: 540 });
    expect(useAmbient.getState().status).toBe('playing'); expect(useAmbient.getState().mode).toBe('expanded');
    api.leaveWindowEdge(); await vi.advanceTimersByTimeAsync(550); await settle();
    expect(mocks.size.mock.calls.at(-1)?.[0]).toMatchObject({ width: 40, height: 5 });
    expect(localStorage.getItem('ambient-window-position-v1')).toContain('hidden');
  });
  it('recovers to a full visible window if a native viewport write fails', async () => {
    await api.initializeWindow(); await settle();
    mocks.size.mockRejectedValueOnce(new Error('Native write failed'));
    await api.changeMode('expanded'); await settle();
    expect(mocks.show).toHaveBeenCalled();
    expect(mocks.size.mock.calls.at(-1)?.[0]).toMatchObject({ height: 36 });
    const { useAmbient } = await import('./store'); expect(useAmbient.getState().error).toContain('窗口位置调整失败');
    expect(useAmbient.getState().mode).toBe('collapsed');
  });
});
