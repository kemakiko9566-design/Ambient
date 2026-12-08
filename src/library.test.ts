import { beforeEach, describe, expect, it, vi } from 'vitest';
import { filterSources, migratePreviousSource, newRadio, restoreLastSource, useLibrary } from './library';
import { useAmbient } from './store';
import { editSource, deleteSource } from './libraryActions';
import { audioService } from './audio';
import { removeLocalFile } from './localFiles';
import type { LocalSource } from './types';
vi.mock('./audio', () => ({ audioService: { stop: vi.fn() } }));
vi.mock('./localFiles', () => ({ removeLocalFile: vi.fn(async () => {}) }));
beforeEach(() => { localStorage.clear(); useLibrary.setState({ sources: [], lastSourceId: null }); useAmbient.getState().set({ source: null, status: 'idle' }); vi.clearAllMocks(); });
describe('source library', () => {
  it('removes old untouched defaults while preserving favorites, edits and user sources', async () => {
    const seed = { ...newRadio('Old default', 'https://example.com/default'), createdAt: 1796342400000, updatedAt: 1796342400000 };
    const favorite = { ...seed, id: 'favorite', isFavorite: true };
    const edited = { ...seed, id: 'edited', updatedAt: seed.updatedAt + 1 };
    const custom = newRadio('Custom', 'https://example.com/custom');
    localStorage.setItem('ambient-source-library-v1', JSON.stringify({ version: 0, state: { sources: [seed, favorite, edited, custom], lastSourceId: seed.id } }));
    await useLibrary.persist.rehydrate();
    expect(useLibrary.getState().sources).toEqual([favorite, edited, custom]);
    expect(restoreLastSource()).toBeNull();
  });
  it('persists add, edit, favorite, last reference and remove', async () => {
    const source = newRadio('  Ambient test  ', 'https://example.com/live');
    useLibrary.getState().add(source); useLibrary.getState().favorite(source.id); useLibrary.getState().remember(source.id);
    useLibrary.getState().update(source.id, { name: 'Renamed', url: 'https://example.com/new' });
    const snapshot = localStorage.getItem('ambient-source-library-v1')!;
    useLibrary.setState({ sources: [], lastSourceId: null }, false);
    localStorage.setItem('ambient-source-library-v1', snapshot);
    await useLibrary.persist.rehydrate();
    const persisted = JSON.parse(localStorage.getItem('ambient-source-library-v1')!);
    expect(persisted.state.sources[0].name).toBe('Renamed');
    expect(useLibrary.getState().sources[0]).toMatchObject({ name: 'Renamed', url: 'https://example.com/new' });
    expect(restoreLastSource()?.isFavorite).toBe(true);
    useLibrary.getState().remove(source.id);
    expect(useLibrary.getState().sources).toHaveLength(0); expect(restoreLastSource()).toBeNull();
  });
  it('composes name search, type and favorite filters', () => {
    const radio = { ...newRadio('Deep Space', 'https://example.com'), isFavorite: true };
    const local: LocalSource = { ...radio, id: 'local', name: 'Space Piano', kind: 'local', storage: 'browser', fileRef: 'local', fileName: 'piano.wav' };
    expect(filterSources([radio, local], ' space ', 'radio', true)).toEqual([radio]);
    expect(filterSources([radio, local], 'missing', 'all', false)).toEqual([]);
  });
  it('rejects invalid edits without changing the saved source', () => {
    const source = newRadio('Name', 'https://example.com'); useLibrary.getState().add(source);
    expect(() => useLibrary.getState().update(source.id, { url: 'javascript:alert(1)' })).toThrow();
    expect(useLibrary.getState().sources[0]).toEqual(source);
  });
  it('renames active playback without stopping and stops only for URL changes', () => {
    const source = newRadio('Old', 'https://example.com'); useLibrary.getState().add(source);
    useAmbient.getState().set({ source, status: 'playing' });
    editSource(source.id, { name: 'New' }); expect(audioService.stop).not.toHaveBeenCalled(); expect(useAmbient.getState().source?.name).toBe('New');
    editSource(source.id, { name: 'New', url: 'https://example.com/changed' }); expect(audioService.stop).toHaveBeenCalledOnce();
  });
  it('stops a removed active source and drops its file reference', async () => {
    const source = newRadio('Remove', 'https://example.com'); useLibrary.getState().add(source); useAmbient.getState().set({ source });
    await deleteSource(source.id);
    expect(audioService.stop).toHaveBeenCalledOnce(); expect(removeLocalFile).toHaveBeenCalledWith(source); expect(useLibrary.getState().sources).toHaveLength(0);
  });
  it('migrates a legacy custom radio once without autoplay', () => {
    localStorage.setItem('ambient-preferences-v1', JSON.stringify({ state: { source: { kind: 'radio', name: 'Legacy', url: 'https://example.com/live' } } }));
    migratePreviousSource(); migratePreviousSource();
    expect(useLibrary.getState().sources).toHaveLength(1); expect(restoreLastSource()?.name).toBe('Legacy'); expect(useAmbient.getState().status).toBe('idle');
  });
});
