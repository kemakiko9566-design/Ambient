import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { validateRadioUrl } from './sources';
import type { LocalSource, RadioSource, Source } from './types';

interface LibraryState {
  sources: Source[];
  lastSourceId: string | null;
  add: (source: Source) => void;
  update: (id: string, changes: { name?: string; url?: string }) => Source;
  favorite: (id: string) => void;
  remove: (id: string) => void;
  remember: (id: string) => void;
}
export function newRadio(name: string, url: string): RadioSource {
  if (!name.trim()) throw new Error('请填写电台名称。');
  const now = Date.now();
  return { id: crypto.randomUUID(), kind: 'radio', name: name.trim(), url: validateRadioUrl(url),
    description: new URL(url.trim()).hostname, isFavorite: false, createdAt: now, updatedAt: now };
}
export function describeLocal(source: LocalSource) {
  return `${source.fileName}${source.size ? ` · ${(source.size / 1024 / 1024).toFixed(1)} MB` : ''}`;
}
export function filterSources(sources: Source[], query: string, kind: 'all' | 'radio' | 'local', favorites: boolean) {
  return sources.filter((source) => (kind === 'all' || source.kind === kind) && (!favorites || source.isFavorite) && source.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
}

// One small JSON record for metadata. Audio bytes stay out of localStorage.
export const useLibrary = create<LibraryState>()(persist((set, get) => ({
  sources: [], lastSourceId: null,
  add: (source) => set((state) => ({ sources: state.sources.some((item) => item.id === source.id) ? state.sources : [...state.sources, source] })),
  update: (id, changes) => {
    const source = get().sources.find((item) => item.id === id);
    if (!source) throw new Error('该音源已被移除。');
    const name = (changes.name ?? source.name).trim();
    if (!name) throw new Error('名称不能为空。');
    const updated = source.kind === 'radio' ? { ...source, name, url: validateRadioUrl(changes.url ?? source.url), updatedAt: Date.now() } : { ...source, name, updatedAt: Date.now() };
    if (updated.kind === 'radio' && changes.url) updated.description = new URL(updated.url).hostname;
    set((state) => ({ sources: state.sources.map((item) => item.id === id ? updated : item) }));
    return updated;
  },
  favorite: (id) => set((state) => ({ sources: state.sources.map((item) => item.id === id ? { ...item, isFavorite: !item.isFavorite, updatedAt: Date.now() } : item) })),
  remove: (id) => set((state) => ({ sources: state.sources.filter((item) => item.id !== id), lastSourceId: state.lastSourceId === id ? null : state.lastSourceId })),
  remember: (id) => set({ lastSourceId: id }),
}), {
  name: 'ambient-source-library-v1', version: 1,
  migrate: (persisted) => {
    const saved = persisted as Pick<LibraryState, 'sources' | 'lastSourceId'>;
    // Remove untouched defaults from the previous release; keep user edits and favorites.
    const sources = saved.sources.filter((source) => !(source.kind === 'radio' &&
      source.createdAt === 1796342400000 && source.updatedAt === source.createdAt && !source.isFavorite));
    return { sources, lastSourceId: sources.some((source) => source.id === saved.lastSourceId) ? saved.lastSourceId : null };
  },
  partialize: ({ sources, lastSourceId }) => ({ sources, lastSourceId }),
}));

export function restoreLastSource(): Source | null {
  const library = useLibrary.getState();
  return library.sources.find((source) => source.id === library.lastSourceId) ?? null;
}

// Import the previous preview's remembered custom station once, without autoplay.
export function migratePreviousSource() {
  if (localStorage.getItem('ambient-library-migrated-v1')) return;
  try {
    const old = JSON.parse(localStorage.getItem('ambient-preferences-v1') ?? '{}').state?.source;
    if (old?.kind === 'radio' && typeof old.url === 'string' && typeof old.name === 'string') {
      const match = useLibrary.getState().sources.find((source) => source.kind === 'radio' && source.url === old.url);
      const source = match ?? newRadio(old.name, old.url);
      if (!match) useLibrary.getState().add(source);
      useLibrary.getState().remember(source.id);
    }
    localStorage.setItem('ambient-library-migrated-v1', 'true');
  } catch { /* A malformed legacy record must not prevent startup. */ }
}
