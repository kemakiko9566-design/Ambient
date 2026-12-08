import { validateRadioUrl } from './sources';
import type { RadioSource } from './types';

const servers = ['https://de1.api.radio-browser.info', 'https://de2.api.radio-browser.info'];
export interface DirectoryQuery { name?: string; tag?: string; offset?: number; }

export async function searchRadioDirectory(query: DirectoryQuery, signal: AbortSignal): Promise<RadioSource[]> {
  const params = new URLSearchParams({ hidebroken: 'true', is_https: 'true', limit: '30',
    offset: String(query.offset ?? 0), order: query.name?.trim() ? 'clickcount' : 'random', reverse: 'true' });
  if (query.name?.trim()) params.set('name', query.name.trim());
  if (query.tag) params.set('tag', query.tag);
  for (const server of servers) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, 8000);
    try {
      const response = await fetch(`${server}/json/stations/search?${params}`, { signal: controller.signal });
      if (!response.ok) throw new Error('目录服务暂不可用');
      const records: unknown = await response.json();
      if (!Array.isArray(records)) throw new Error('目录数据格式错误');
      const seen = new Set<string>();
      return records.flatMap((record): RadioSource[] => {
        if (!record || typeof record !== 'object') return [];
        const row = record as Record<string, unknown>;
        if (typeof row.stationuuid !== 'string' || typeof row.name !== 'string' || !row.name.trim() ||
          row.hls !== 0 || row.lastcheckok !== 1) return [];
        try {
          const url = validateRadioUrl(String(row.url_resolved || row.url || ''));
          if (!url.startsWith('https:') || /\.m3u8(?:[?#]|$)/i.test(url) || seen.has(url)) return [];
          seen.add(url);
          const now = Date.now();
          return [{ id: `radio-browser:${row.stationuuid}`, name: row.name.trim(), kind: 'radio', url,
            description: [row.country, typeof row.tags === 'string' ? row.tags.split(',').slice(0, 3).join(' / ') : ''].filter(Boolean).join(' · '),
            isFavorite: false, createdAt: now, updatedAt: now }];
        } catch { return []; }
      });
    } catch {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    } finally {
      clearTimeout(timer); signal.removeEventListener('abort', abort);
    }
  }
  throw new Error('暂时无法获取电台目录，请检查网络后重试。');
}
