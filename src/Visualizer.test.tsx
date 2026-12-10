import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Visualizer } from './Visualizer';
import { useAmbient } from './store';
import { renderDockFrame } from './dockingView';
const analyser = { fftSize: 2048, frequencyBinCount: 1024, getByteTimeDomainData: vi.fn((data: Uint8Array) => data.fill(180)), getByteFrequencyData: vi.fn((data: Uint8Array) => data.fill(120)) };
vi.mock('./audio', () => ({ audioService: { getAnalyser: () => analyser } }));
let root: ReturnType<typeof createRoot>, container: HTMLDivElement;
let frames: Map<number, FrameRequestCallback>, nextId: number, hidden: boolean;
let intersection: IntersectionObserverCallback;
const context = { setTransform: vi.fn(), clearRect: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), roundRect: vi.fn(), fill: vi.fn(), save: vi.fn(), restore: vi.fn(), fillRect: vi.fn(), createRadialGradient: vi.fn((..._coordinates: number[]) => ({ addColorStop: vi.fn() })) };
function tick(time: number) { const callbacks = [...frames.values()]; frames.clear(); act(() => callbacks.forEach((callback) => callback(time))); }
beforeEach(() => {
  vi.clearAllMocks(); frames = new Map(); nextId = 0; hidden = false;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(++nextId, callback); return nextId; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  vi.stubGlobal('IntersectionObserver', class { constructor(callback: IntersectionObserverCallback) { intersection = callback; } observe() {} disconnect() {} });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
  vi.spyOn(HTMLCanvasElement.prototype, 'clientHeight', 'get').mockReturnValue(90);
  useAmbient.getState().set({ status: 'playing', analysisAvailable: true, visualMode: 'waveform', reducedMotion: false });
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  act(() => root.render(<Visualizer />));
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe('actual audio canvas lifecycle', () => {
  it('shows labelled playback activity without pretending to sample an unavailable stream', () => {
    act(() => { useAmbient.getState().set({ visualMode: 'spectrum', analysisAvailable: false }); root.render(<Visualizer compact />); });
    tick(100); const first = context.roundRect.mock.calls.map((bar) => bar[3]);
    tick(400); expect(context.roundRect.mock.calls.slice(8).map((bar) => bar[3])).not.toEqual(first);
    expect(analyser.getByteFrequencyData).not.toHaveBeenCalled();
    expect(container.querySelector('canvas')?.getAttribute('aria-label')).toContain('非实时频谱');
    act(() => useAmbient.getState().set({ status: 'paused' }));
    for (let time = 500; time < 2500; time += 100) tick(time);
    expect(frames.size).toBe(0);
  });
  it('respects reduced motion for unavailable-analysis playback', () => {
    act(() => useAmbient.getState().set({ analysisAvailable: false, visualMode: 'spectrum', reducedMotion: true }));
    tick(100); expect(frames.size).toBe(0);
    expect(context.roundRect.mock.calls.every((bar) => bar[3] === 2)).toBe(true);
  });
  it('stops canvas sampling while edge-hidden and resumes without changing playback', () => {
    tick(100);
    const frame = { rect: { x: 0, y: 0, width: 240, height: 5 }, offset: 49, fullHeight: 54, scale: 1, mode: 'hidden' as const, sleeping: true, dragging: false };
    act(() => renderDockFrame(frame, true));
    expect(frames.size).toBe(0); const reads = analyser.getByteTimeDomainData.mock.calls.length;
    tick(300); expect(analyser.getByteTimeDomainData).toHaveBeenCalledTimes(reads);
    expect(useAmbient.getState().status).toBe('playing');
    act(() => renderDockFrame({ ...frame, sleeping: false, offset: 0 }, true)); tick(500);
    expect(analyser.getByteTimeDomainData).toHaveBeenCalledTimes(reads + 1);
  });
  it('keeps real samples for pause decay and then stops scheduling', () => {
    tick(100); expect(analyser.getByteTimeDomainData).toHaveBeenCalledOnce();
    const playingY = context.lineTo.mock.calls.at(-1)![1];
    act(() => useAmbient.getState().set({ status: 'paused' })); tick(150);
    const pausedY = context.lineTo.mock.calls.at(-1)![1];
    expect(pausedY).toBeGreaterThan(45); expect(pausedY).toBeLessThan(playingY);
    for (let time = 200; time < 1200; time += 50) tick(time);
    expect(frames.size).toBe(0); expect(analyser.getByteTimeDomainData).toHaveBeenCalledOnce();
  });
  it('cancels all canvas work while hidden and restarts on visibility', () => {
    tick(100); hidden = true; act(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(frames.size).toBe(0);
    hidden = false; act(() => document.dispatchEvent(new Event('visibilitychange'))); tick(200);
    expect(analyser.getByteTimeDomainData).toHaveBeenCalledTimes(2);
    act(() => intersection([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver)); expect(frames.size).toBe(0);
  });
  it('reads frequency data only when spectrum is selected', () => {
    act(() => useAmbient.getState().set({ visualMode: 'spectrum' })); tick(100);
    expect(analyser.getByteFrequencyData).toHaveBeenCalledOnce(); expect(analyser.getByteTimeDomainData).not.toHaveBeenCalled(); expect(context.roundRect).toHaveBeenCalledTimes(24);
  });
  it('keeps compact spectrum bars thick and separated within the capsule', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockReturnValue(60);
    vi.spyOn(HTMLCanvasElement.prototype, 'clientHeight', 'get').mockReturnValue(28);
    act(() => { useAmbient.getState().set({ visualMode: 'spectrum' }); root.render(<Visualizer compact />); });
    tick(100);
    const bars = context.roundRect.mock.calls;
    expect(bars).toHaveLength(8);
    for (let index = 0; index < bars.length; index++) {
      const [x, y, width, height] = bars[index];
      expect(width).toBeGreaterThanOrEqual(3);
      expect(x + width).toBeLessThanOrEqual(60);
      expect(y + height).toBeLessThanOrEqual(28);
      if (index > 0) expect(x - bars[index - 1][0] - bars[index - 1][2]).toBeGreaterThanOrEqual(3);
    }
  });
  it('smooths sudden frequency peaks and falls instead of jumping each frame', () => {
    analyser.getByteFrequencyData.mockImplementationOnce((data) => data.fill(255)).mockImplementationOnce((data) => data.fill(0));
    act(() => useAmbient.getState().set({ visualMode: 'spectrum' }));
    tick(100);
    const peakHeight = context.roundRect.mock.calls[0][3];
    expect(peakHeight).toBeLessThan(90 * .35);
    tick(133);
    const fallingHeight = context.roundRect.mock.calls[24][3];
    expect(fallingHeight).toBeLessThan(peakHeight);
    expect(fallingHeight).toBeGreaterThan(peakHeight * .7);
  });
  it('drives the two spheres from measured samples and settles after pause', () => {
    act(() => root.render(<Visualizer ambient />)); tick(100);
    expect(context.createRadialGradient).toHaveBeenCalledTimes(2);
    const firstRadius = context.createRadialGradient.mock.calls[0][5];
    tick(150);
    expect(context.createRadialGradient.mock.calls[2][5]).toBeGreaterThan(firstRadius);
    act(() => useAmbient.getState().set({ status: 'paused' }));
    const reads = analyser.getByteTimeDomainData.mock.calls.length;
    for (let time = 200; time < 2000; time += 50) tick(time);
    expect(frames.size).toBe(0); expect(analyser.getByteTimeDomainData).toHaveBeenCalledTimes(reads);
  });
  it('keeps the spheres stationary with silent audio and reduced motion', () => {
    analyser.getByteTimeDomainData.mockImplementationOnce((data) => data.fill(128));
    act(() => root.render(<Visualizer ambient />)); tick(100);
    const silentRadius = context.createRadialGradient.mock.calls[0][5];
    act(() => useAmbient.getState().set({ reducedMotion: true })); tick(150);
    expect(context.createRadialGradient.mock.calls[2][5]).toBe(silentRadius); expect(frames.size).toBe(0);
  });
});

