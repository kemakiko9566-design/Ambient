import { afterEach, describe, expect, it, vi } from 'vitest';
import { searchRadioDirectory } from './radioDirectory';

const station = (changes = {}) => ({ stationuuid: 'live', name: 'Live radio', url_resolved: 'https://example.com/live',
  hls: 0, lastcheckok: 1, country: 'China', tags: 'ambient,jazz', ...changes });
afterEach(() => vi.unstubAllGlobals());
describe('live radio directory', () => {
  it('queries the server and excludes broken, insecure, HLS and duplicate streams', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => [station(), station({ stationuuid: 'duplicate' }),
      station({ url_resolved: 'http://example.com/live' }), station({ hls: 1 }), station({ lastcheckok: 0 }),
      station({ url_resolved: 'https://example.com/live.m3u8' }), null] });
    vi.stubGlobal('fetch', fetcher);
    const result = await searchRadioDirectory({ name: '中文 & music', tag: 'ambient', offset: 30 }, new AbortController().signal);
    const url = new URL(fetcher.mock.calls[0][0]);
    expect(url.searchParams.get('name')).toBe('中文 & music');
    expect(url.searchParams.get('tag')).toBe('ambient');
    expect(url.searchParams.get('offset')).toBe('30');
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: 'radio-browser:live', name: 'Live radio', url: 'https://example.com/live' });
  });
  it('tries another directory server if the first fails', async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(new TypeError('Network')).mockResolvedValueOnce({ ok: true, json: async () => [station()] });
    vi.stubGlobal('fetch', fetcher);
    expect(await searchRadioDirectory({}, new AbortController().signal)).toHaveLength(1);
    expect(new URL(fetcher.mock.calls[0][0]).host).not.toBe(new URL(fetcher.mock.calls[1][0]).host);
  });
  it('reports unavailable directories without supplying a built-in list', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Network')));
    await expect(searchRadioDirectory({}, new AbortController().signal)).rejects.toThrow('无法获取电台目录');
  });
  it('does not retry a cancelled search', async () => {
    const controller = new AbortController();
    const fetcher = vi.fn().mockImplementation(async () => { controller.abort(); throw new DOMException('Aborted', 'AbortError'); });
    vi.stubGlobal('fetch', fetcher);
    await expect(searchRadioDirectory({}, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetcher).toHaveBeenCalledOnce();
  });
});
