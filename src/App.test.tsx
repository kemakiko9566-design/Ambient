import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { useAmbient } from './store';
import { audioService } from './audio';

vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => false }));
vi.mock('./Visualizer', () => ({ Visualizer: () => <canvas /> }));
vi.mock('./SourceLibrary', () => ({ SourceLibrary: () => <div /> }));
vi.mock('./audio', () => ({ audioService: { toggle: vi.fn(), stop: vi.fn(), mute: vi.fn(), volume: vi.fn() } }));
vi.mock('./window', () => ({
  initializeWindow: async () => {}, dragWindow: async () => {}, setAlwaysOnTop: async () => {},
  changeMode: async (mode: 'collapsed' | 'expanded') => { useAmbient.getState().set({ mode }); },
}));

let container: HTMLDivElement, root: ReturnType<typeof createRoot>;
function pointer(target: Element, type: string, x = 0, y = 0) {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y });
  Object.defineProperties(event, { pointerId: { value: 1 }, isPrimary: { value: true } });
  act(() => target.dispatchEvent(event));
}
beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  HTMLElement.prototype.setPointerCapture = vi.fn();
  useAmbient.getState().set({ mode: 'collapsed', status: 'idle', source: null, error: null });
  container = document.createElement('div'); document.body.append(container);
  root = createRoot(container); act(() => root.render(<App />));
});
afterEach(() => {
  act(() => root.unmount()); container.remove();
  delete (HTMLElement.prototype as Partial<HTMLElement>).setPointerCapture;
  vi.useRealTimers(); vi.unstubAllGlobals();
});
const body = () => container.querySelector('.capsule-body')!;
function click(target: Element) { act(() => target.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))); }
describe('island click interaction', () => {
  it('expands with one click and closes with one click on the top', () => {
    expect(container.querySelector('.capsule-mode')).toBeNull();
    click(body());
    expect(useAmbient.getState().mode).toBe('expanded');
    expect(container.querySelector('[aria-label="迷你模式"]')).toBeNull();
    click(container.querySelector('.island-toggle')!);
    expect(useAmbient.getState().mode).toBe('collapsed');
  });
  it('has no hold timer and expands when clicking the capsule waveform', async () => {
    pointer(body(), 'pointerdown');
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(useAmbient.getState().mode).toBe('collapsed');
    pointer(body(), 'pointerup');
    click(container.querySelector('canvas')!);
    expect(useAmbient.getState().mode).toBe('expanded');
  });
  it('does not treat dragging as a toggle', () => {
    const handle = container.querySelector('.island-handle')!;
    pointer(handle, 'pointerdown'); pointer(handle, 'pointermove', 11); pointer(handle, 'pointerup', 11);
    click(handle);
    expect(useAmbient.getState().mode).toBe('collapsed');
    pointer(handle, 'pointerdown'); pointer(handle, 'pointerup'); click(handle);
    expect(useAmbient.getState().mode).toBe('expanded');
    const top = container.querySelector('.header-drag')!;
    pointer(top, 'pointerdown'); pointer(top, 'pointermove', 11); pointer(top, 'pointerup', 11); click(top);
    expect(useAmbient.getState().mode).toBe('expanded');
    pointer(top, 'pointerdown'); pointer(top, 'pointerup'); click(top);
    expect(useAmbient.getState().mode).toBe('collapsed');
  });
  it('keeps playback and settings controls independent of the toggle', () => {
    act(() => useAmbient.getState().set({ source: { id: 'test', kind: 'radio', name: 'Test', url: 'https://example.com/live', description: '', isFavorite: false, createdAt: 1, updatedAt: 1 } }));
    const play = container.querySelector('[aria-label="播放"]')!;
    click(play);
    expect(audioService.toggle).toHaveBeenCalledOnce();
    expect(useAmbient.getState().mode).toBe('collapsed');
    click(body()); click(container.querySelector('[aria-label="设置"]')!);
    expect(useAmbient.getState().mode).toBe('expanded');
    expect(container.querySelector('.settings')).not.toBeNull();
  });
  it('supports accessible button activation and outside dismissal', () => {
    act(() => (body() as HTMLButtonElement).click());
    expect(useAmbient.getState().mode).toBe('expanded');
    pointer(container.querySelector('.content')!, 'pointerdown');
    expect(useAmbient.getState().mode).toBe('expanded');
    pointer(document.body, 'pointerdown');
    expect(useAmbient.getState().mode).toBe('collapsed');
  });
  it('closes with Escape and leaves playback running', () => {
    act(() => useAmbient.getState().set({ mode: 'expanded', status: 'playing' }));
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(useAmbient.getState().mode).toBe('collapsed');
    expect(useAmbient.getState().status).toBe('playing');
    expect(audioService.stop).not.toHaveBeenCalled();
  });
});
