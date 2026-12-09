import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlaybackCoordinator } from './playbackCoordinator';

class FakeChannel {
  static channels = new Set<FakeChannel>();
  onmessage: ((event: { data: unknown }) => void) | null = null;
  constructor() { FakeChannel.channels.add(this); }
  postMessage(data: unknown) {
    for (const channel of FakeChannel.channels) if (channel !== this) queueMicrotask(() => {
      if (FakeChannel.channels.has(channel)) channel.onmessage?.({ data });
    });
  }
  close() { FakeChannel.channels.delete(this); }
}

beforeEach(() => {
  FakeChannel.channels.clear();
  vi.stubGlobal('BroadcastChannel', FakeChannel);
  vi.spyOn(Date, 'now').mockReturnValue(100);
  vi.spyOn(crypto, 'randomUUID').mockReturnValueOnce('00000000-0000-0000-0000-000000000001').mockReturnValueOnce('00000000-0000-0000-0000-000000000002');
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('playback between Ambient windows', () => {
  it('keeps one owner when two windows start at the same instant', async () => {
    const firstPaused = vi.fn(), secondPaused = vi.fn();
    const first = new PlaybackCoordinator(firstPaused), second = new PlaybackCoordinator(secondPaused);
    first.claim(); second.claim(); await Promise.resolve();
    expect(firstPaused).toHaveBeenCalledOnce(); expect(secondPaused).not.toHaveBeenCalled();
    first.claim(); await Promise.resolve();
    expect(secondPaused).toHaveBeenCalledOnce();
    first.close(); second.close();
  });
  it('does not interrupt a window that is already paused or closed', async () => {
    const paused = vi.fn();
    const first = new PlaybackCoordinator(paused), second = new PlaybackCoordinator(vi.fn());
    first.claim(); first.release(); second.claim(); await Promise.resolve();
    expect(paused).not.toHaveBeenCalled();
    first.close(); second.claim(); await Promise.resolve();
    expect(paused).not.toHaveBeenCalled(); second.close();
  });
});
