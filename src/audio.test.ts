import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioService } from './audio';
import { useAmbient } from './store';
import { validateRadioUrl, localMime } from './sources';
import type { LocalSource, RadioSource } from './types';
import { resolveSourceUrl } from './localFiles';
vi.mock('./localFiles', () => ({ resolveSourceUrl: vi.fn(async (source) => ({ url: source.kind === 'radio' ? source.url : `blob:${source.id}`, owned: source.kind === 'local' })) }));

class FakeAudio extends EventTarget {
  static instances: FakeAudio[] = [];
  src = ''; paused = true; volume = 1; muted = false; crossOrigin: string | null = null;
  preload = '';
  error: { code: number } | null = null;
  play = vi.fn(async () => { this.paused = false; this.dispatchEvent(new Event('playing')); });
  pause() { this.paused = true; this.dispatchEvent(new Event('pause')); }
  load() {}
  getAttribute(key: string) { return key === 'src' ? this.src || null : null; }
  removeAttribute(key: string) { if (key === 'src') this.src = ''; }
  constructor() { super(); FakeAudio.instances.push(this); }
}
class FakeContext {
  resume = vi.fn(async () => {});
  close = vi.fn(async () => {});
}
const radio = (id: string): RadioSource => ({ id, name: id, kind: 'radio', url: `https://example.com/${id}.mp3`, description: 'test', isFavorite: false, createdAt: 1, updatedAt: 1 });
const local = (id: string): LocalSource => ({ id, name: id, kind: 'local', storage: 'browser', fileRef: id, fileName: `${id}.wav`, description: 'test', isFavorite: false, createdAt: 1, updatedAt: 1 });
let service: AudioService;
beforeEach(() => {
  FakeAudio.instances = [];
  vi.stubGlobal('Audio', FakeAudio); vi.stubGlobal('AudioContext', FakeContext);
  vi.stubGlobal('URL', class extends URL { static revokeObjectURL = vi.fn(); });
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, type: 'cors', body: { cancel: vi.fn(async () => {}) } })));
  useAmbient.getState().set({ status: 'idle', source: null, volume: .65, muted: false, error: null });
  service = new AudioService();
});
afterEach(() => { service.dispose(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('application audio lifetime', () => {
  it('reuses one player when sources and island layouts change', async () => {
    await service.select(radio('a'));
    useAmbient.getState().set({ mode: 'expanded' });
    await service.select(radio('b'));
    expect(FakeAudio.instances).toHaveLength(1);
    expect(useAmbient.getState().status).toBe('playing');
    expect(FakeAudio.instances[0].src).toContain('b.mp3');
  });
  it('does not let an old network probe overwrite a newer source', async () => {
    let resolveOld!: (value: unknown) => void;
    vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; })).mockResolvedValue({ ok: true, type: 'cors' }));
    const first = service.select(radio('a')); await vi.waitFor(() => expect(resolveOld).toBeDefined());
    await service.select(radio('b'));
    resolveOld({ ok: true, type: 'cors' }); await first;
    expect(FakeAudio.instances[0].src).toContain('b.mp3');
    expect(useAmbient.getState().source?.id).toBe('b');
  });
  it('continues direct output when CORS analysis is unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('CORS')));
    await service.select(radio('a'));
    expect(useAmbient.getState().status).toBe('playing');
    expect(useAmbient.getState().analysisAvailable).toBe(false);
    expect(FakeAudio.instances[0].crossOrigin).toBeNull();
  });
  it('clears stale sampling availability after falling back to direct radio output', async () => {
    await service.select(radio('a')); useAmbient.getState().set({ analysisAvailable: true });
    const audio = FakeAudio.instances[0]; audio.error = { code: 2 }; audio.dispatchEvent(new Event('error'));
    expect(audio.crossOrigin).toBeNull(); expect(useAmbient.getState().status).toBe('playing');
    expect(useAmbient.getState().analysisAvailable).toBe(false); expect(service.getAnalyser()).toBeNull();
  });
  it('reports timeout and pauses pending media', async () => {
    vi.useFakeTimers();
    await service.select(radio('a'));
    // A running stream stalls without reaching another playing event.
    const audio = FakeAudio.instances[0]; audio.paused = false; audio.dispatchEvent(new Event('waiting'));
    await vi.advanceTimersByTimeAsync(20001);
    expect(useAmbient.getState().status).toBe('error');
    expect(useAmbient.getState().error).toContain('超时');
    expect(audio.paused).toBe(true);
  });
  it('applies stored volume and mute and pauses without rebuilding', async () => {
    await service.select(radio('a')); service.volume(.3); service.mute(); await service.toggle();
    expect(FakeAudio.instances[0].volume).toBe(.3);
    expect(FakeAudio.instances[0].muted).toBe(true);
    expect(useAmbient.getState().status).toBe('paused');
    await service.toggle(); expect(useAmbient.getState().status).toBe('playing');
    expect(FakeAudio.instances).toHaveLength(1);
  });
  it('releases ended capture tracks and attaches fresh analysis on replay', async () => {
    const stop = vi.fn(), disconnect = vi.fn();
    const capture = vi.fn(() => ({ getTracks: () => [{ stop }] }));
    const createSource = vi.fn(() => ({ connect: vi.fn(), disconnect }));
    vi.stubGlobal('AudioContext', class extends FakeContext {
      createMediaStreamSource = createSource;
      createAnalyser = () => ({ fftSize: 1024, smoothingTimeConstant: .82 });
    });
    Object.assign(FakeAudio.prototype, { captureStream: capture });
    await service.select(local('file'));
    const audio = FakeAudio.instances[0]; audio.paused = true; audio.dispatchEvent(new Event('ended'));
    expect(stop).toHaveBeenCalledOnce();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(useAmbient.getState().analysisAvailable).toBe(false);
    await service.toggle();
    expect(capture).toHaveBeenCalledTimes(2);
    expect(createSource).toHaveBeenCalledTimes(2);
    expect(useAmbient.getState().analysisAvailable).toBe(true);
    delete (FakeAudio.prototype as FakeAudio & { captureStream?: unknown }).captureStream;
  });
  it('releases old local object URLs when switching sources', async () => {
    const revoke = vi.fn(); vi.stubGlobal('URL', class extends URL { static revokeObjectURL = revoke; });
    await service.select(local('local-a'));
    await service.select(radio('a'));
    expect(revoke).toHaveBeenCalledWith('blob:local-a');
  });
  it('does not report a readable HTTP response as playable audio', async () => {
    const task = service.select(radio('a'));
    await vi.waitFor(() => expect(FakeAudio.instances).toHaveLength(1));
    FakeAudio.instances[0].play = vi.fn(async () => {});
    await task;
    expect(useAmbient.getState().status).toBe('loading');
    const audio = FakeAudio.instances[0]; audio.crossOrigin = null; audio.error = { code: 4 }; audio.dispatchEvent(new Event('error'));
    expect(useAmbient.getState().errorKind).toBe('invalid-audio');
    expect(useAmbient.getState().status).toBe('error');
  });
  it('classifies network media failures separately', async () => {
    await service.select(radio('a'));
    const audio = FakeAudio.instances[0]; audio.crossOrigin = null; audio.error = { code: 2 }; audio.dispatchEvent(new Event('error'));
    expect(useAmbient.getState().errorKind).toBe('connection');
  });
  it('revokes a late local URL after cancellation without playing it', async () => {
    let finish!: (value: { url: string; owned: boolean }) => void;
    vi.mocked(resolveSourceUrl).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const pending = service.select(local('delayed'));
    service.stop(); finish({ url: 'blob:late', owned: true }); await pending;
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:late');
    expect(FakeAudio.instances[0].src).toBe('');
    expect(useAmbient.getState().status).toBe('idle');
  });
  it('keeps the context singular when analysis fails', async () => {
    const context = vi.fn(function () { throw new Error('Analysis unavailable'); });
    vi.stubGlobal('AudioContext', context);
    await service.select(radio('a'));
    expect(useAmbient.getState().status).toBe('playing');
  });
  it('creates only one context across source and layout changes', async () => {
    const factory = vi.fn(function () { return new FakeContext(); }); vi.stubGlobal('AudioContext', factory);
    await service.select(radio('a')); useAmbient.getState().set({ mode: 'collapsed', visualMode: 'spectrum' }); await service.select(radio('b'));
    expect(factory).toHaveBeenCalledOnce(); expect(FakeAudio.instances).toHaveLength(1);
  });
});
describe('source validation', () => {
  it('rejects executable schemes and embedded credentials', () => {
    expect(() => validateRadioUrl('javascript:alert(1)')).toThrow();
    expect(() => validateRadioUrl('https://user:password@example.com')).toThrow();
    expect(validateRadioUrl(' https://example.com/live ')).toBe('https://example.com/live');
  });
  it('validates local extensions case-insensitively', () => {
    expect(localMime('song.MP3')).toBe('audio/mpeg');
    expect(() => localMime('program.exe')).toThrow();
  });
});
