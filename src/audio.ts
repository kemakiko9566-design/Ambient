import { useAmbient } from './store';
import { useLibrary } from './library';
import { resolveSourceUrl } from './localFiles';
import type { PlaybackError, Source } from './types';
import { validateRadioUrl } from './sources';
import { PlaybackCoordinator } from './playbackCoordinator';

// Application-owned engine. UI layouts never create or dispose the player.
export class AudioService {
  private audio: HTMLAudioElement | null = null;
  private context: AudioContext | null = null;
  private node: MediaStreamAudioSourceNode | null = null;
  private stream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private generation = 0;
  private timeout: ReturnType<typeof setTimeout> | null = null;
  private probe: AbortController | null = null;
  private objectUrl: string | null = null;
  private analysisDisabled = false;
  private corsFallbackUsed = false;
  private closed = false;
  private coordinator: PlaybackCoordinator | null = null;
  private set = (state: Parameters<ReturnType<typeof useAmbient.getState>['set']>[0]) => useAmbient.getState().set(state);

  private ensureAudio() {
    if (this.audio) return this.audio;
    this.coordinator = new PlaybackCoordinator(() => {
      const source = useAmbient.getState().source;
      this.stop(source); this.set({ status: 'paused' });
    });
    const audio = new Audio();
    audio.preload = 'none';
    audio.volume = useAmbient.getState().volume;
    audio.muted = useAmbient.getState().muted;
    audio.addEventListener('playing', () => {
      if (useAmbient.getState().status === 'error') { audio.pause(); return; }
      if (!audio.paused && audio.getAttribute('src')) {
        this.coordinator?.claim();
        this.clearTimer(); this.set({ status: 'playing', error: null, errorKind: null }); this.attachAnalysis();
      }
    });
    audio.addEventListener('waiting', () => {
      if (!audio.paused && audio.getAttribute('src') && useAmbient.getState().status !== 'error') {
        this.set({ status: 'loading' }); this.startTimer(this.generation);
      }
    });
    audio.addEventListener('pause', () => {
      this.coordinator?.release();
      if (audio.getAttribute('src') && !['error', 'loading', 'idle'].includes(useAmbient.getState().status)) this.set({ status: 'paused' });
    });
    audio.addEventListener('ended', () => {
      this.coordinator?.release();
      this.clearTimer(); this.releaseCapture(); this.set({ status: 'paused', analysisAvailable: false });
    });
    audio.addEventListener('error', () => {
      if (!audio.getAttribute('src')) return;
      // Redirects may have different CORS headers than the probe. Try direct
      // playback once before reporting failure; analysis never owns output.
      if (audio.crossOrigin && useAmbient.getState().source?.kind === 'radio' && !this.corsFallbackUsed) {
        this.corsFallbackUsed = true; this.analysisDisabled = true; this.releaseCapture();
        audio.crossOrigin = null; audio.load(); this.startTimer(this.generation);
        const generation = this.generation;
        void audio.play().catch((error) => { if (generation === this.generation) this.playFailure(error); });
        return;
      }
      if (audio.error?.code === 2) this.fail('connection', '无法连接音源或连接已中断，请检查网络后重试。');
      else this.fail('invalid-audio', '未获取到有效音频，地址可能不是音频流，或格式不受支持。');
    });
    this.audio = audio;
    return audio;
  }
  private clearTimer() { if (this.timeout) clearTimeout(this.timeout); this.timeout = null; }
  private releaseCapture() {
    this.node?.disconnect(); this.node = null;
    this.stream?.getTracks().forEach((track) => track.stop()); this.stream = null;
  }
  private releaseUrl() { if (this.objectUrl) URL.revokeObjectURL(this.objectUrl); this.objectUrl = null; }
  private startTimer(generation: number) {
    this.clearTimer();
    this.timeout = setTimeout(() => { if (generation === this.generation) this.fail('connection', '音源连接或缓冲超时，请检查网络后重试。'); }, 20000);
  }
  private fail(errorKind: PlaybackError, error: string) {
    ++this.generation; this.probe?.abort(); this.clearTimer(); this.releaseCapture();
    this.set({ status: 'error', error, errorKind, analysisAvailable: false }); this.audio?.pause();
  }
  private playFailure(error: unknown) {
    if (error instanceof DOMException && error.name === 'NotAllowedError') this.fail('permission', '播放被系统阻止，请点击播放按钮重试。');
    else if (error instanceof DOMException && error.name === 'NotSupportedError') this.fail('invalid-audio', '未获取到有效音频，或此格式不受支持。');
    else this.fail('connection', '无法连接音源，请检查网络后重试。');
  }
  private async canAnalyze(source: Source, controller: AbortController) {
    if (source.kind === 'local') return true;
    const deadline = setTimeout(() => controller.abort(), 2500);
    try {
      const response = await fetch(source.url, { mode: 'cors', signal: controller.signal });
      const readable = response.ok && response.type !== 'opaque';
      await response.body?.cancel();
      return readable;
    } catch { return false; } finally { clearTimeout(deadline); }
  }

  async select(reference: Source | string) {
    const source = typeof reference === 'string' ? useLibrary.getState().sources.find((item) => item.id === reference) : reference;
    if (!source || this.closed) return;
    if (source.kind === 'radio') {
      try { validateRadioUrl(source.url); }
      catch { this.set({ error: 'URL 格式错误，请输入有效的 HTTP / HTTPS 音频流地址。', errorKind: 'invalid-url' }); return; }
    }
    this.stop(source);
    const generation = this.generation;
    const audio = this.ensureAudio();
    this.set({ status: 'loading', error: null, errorKind: null });
    if (useLibrary.getState().sources.some((item) => item.id === source.id)) useLibrary.getState().remember(source.id);
    this.probe = new AbortController(); this.corsFallbackUsed = false;
    try { this.context ??= new AudioContext(); void this.context.resume().catch(() => {}); }
    catch { /* Direct audible output stays available. */ }
    let resolved: { url: string; owned: boolean };
    try { resolved = await resolveSourceUrl(source); }
    catch (error) {
      if (generation === this.generation) this.fail('file-unavailable', error instanceof Error ? error.message : '本地文件不可用，请重新导入。');
      return;
    }
    if (generation !== this.generation) { if (resolved.owned) URL.revokeObjectURL(resolved.url); return; }
    if (resolved.owned) this.objectUrl = resolved.url;
    const readable = await this.canAnalyze(source, this.probe);
    if (generation !== this.generation) return;
    this.analysisDisabled = !readable;
    audio.crossOrigin = readable ? 'anonymous' : null;
    audio.src = resolved.url;
    this.startTimer(generation);
    try { await audio.play(); }
    catch (error) { if (generation === this.generation && !this.corsFallbackUsed) this.playFailure(error); }
    // Only `playing` establishes success, never an HTTP 200.
  }
  private attachAnalysis() {
    const audio = this.ensureAudio();
    if (this.analysisDisabled || this.node) return;
    try {
      const capturable = audio as HTMLAudioElement & { captureStream?: () => MediaStream };
      if (capturable.captureStream && this.context) {
        this.stream = capturable.captureStream();
        this.node = this.context.createMediaStreamSource(this.stream);
        this.analyser ??= this.context.createAnalyser();
        this.analyser.fftSize = 2048; this.analyser.smoothingTimeConstant = 0.82;
        this.node.connect(this.analyser); this.set({ analysisAvailable: true });
      }
    } catch { this.releaseCapture(); this.set({ analysisAvailable: false }); }
  }
  async toggle() {
    const state = useAmbient.getState();
    if (!state.source || this.closed) return;
    if (state.status === 'playing' || state.status === 'loading') {
      if (state.status === 'loading') { this.stop(state.source); this.set({ status: 'paused' }); }
      else { this.audio?.pause(); this.set({ status: 'paused' }); }
      return;
    }
    if (!this.audio?.src || state.status === 'error') { await this.select(state.source); return; }
    const generation = this.generation;
    try { void this.context?.resume().catch(() => {}); await this.audio.play(); }
    catch (error) { if (generation === this.generation) this.playFailure(error); }
  }
  stop(source: Source | null = null) {
    this.coordinator?.release();
    ++this.generation; this.probe?.abort(); this.clearTimer();
    this.set({ status: 'idle', source, error: null, errorKind: null, analysisAvailable: false });
    this.audio?.pause(); this.audio?.removeAttribute('src'); this.audio?.load();
    this.releaseCapture(); this.releaseUrl();
  }
  volume(value: number) { value = Math.max(0, Math.min(1, value)); this.set({ volume: value }); if (this.audio) this.audio.volume = value; }
  mute() { const muted = !useAmbient.getState().muted; this.set({ muted }); if (this.audio) this.audio.muted = muted; }
  getAnalyser() { return this.analysisDisabled ? null : this.analyser; }
  dispose() { this.stop(); this.closed = true; this.coordinator?.close(); void this.context?.close(); }
}
export const audioService = new AudioService();
if (import.meta.hot) import.meta.hot.dispose(() => audioService.dispose());
