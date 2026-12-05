import 'fake-indexeddb/auto';
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { browserFiles, importBrowserFiles, removeLocalFile, resolveSourceUrl } from './localFiles';
import { useLibrary } from './library';
vi.mock('@tauri-apps/plugin-fs', () => ({ readFile: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => false }));
beforeEach(() => { useLibrary.setState({ sources: [], lastSourceId: null }); vi.stubGlobal('Blob', NodeBlob); vi.stubGlobal('File', NodeFile); vi.stubGlobal('URL', class extends URL { static createObjectURL = vi.fn(() => 'blob:resolved'); }); });
describe('recoverable local files', () => {
  it('imports multiple files without creating URLs, and resolves only on play', async () => {
    const files = [new File(['wave-a'], 'a.wav', { lastModified: 1 }), new File(['wave-b'], 'b.wav', { lastModified: 2 })];
    expect((await importBrowserFiles(files)).added).toBe(2);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    const sources = useLibrary.getState().sources;
    const resolved = await resolveSourceUrl(sources[0]); expect(resolved).toEqual({ url: 'blob:resolved', owned: true });
    expect(JSON.stringify(sources)).not.toContain('blob:');
    expect((await importBrowserFiles(files)).duplicates).toBe(2);
    await removeLocalFile(sources[0]);
    await expect(resolveSourceUrl(sources[0])).rejects.toThrow('丢失');
    expect(await browserFiles.get(sources[1].id)).toBeDefined();
  });
  it('imports supported files while reporting invalid and empty files', async () => {
    const result = await importBrowserFiles([new File(['valid'], 'valid.mp3'), new File(['bad'], 'bad.exe'), new File([], 'empty.wav')]);
    expect(result.added).toBe(1); expect(result.errors).toHaveLength(2); expect(useLibrary.getState().sources).toHaveLength(1);
  });
  it('repairs a missing stored file without duplicating its metadata or favorite', async () => {
    const file = new File(['recoverable'], 'recover.wav', { lastModified: 3 });
    await importBrowserFiles([file]);
    const source = useLibrary.getState().sources[0]; useLibrary.getState().favorite(source.id);
    await removeLocalFile(source);
    expect((await importBrowserFiles([file])).added).toBe(1);
    expect(useLibrary.getState().sources).toHaveLength(1); expect(useLibrary.getState().sources[0].isFavorite).toBe(true);
    await expect(resolveSourceUrl(source)).resolves.toEqual({ url: 'blob:resolved', owned: true });
  });
  it('does not read or delete an original native file during removal', async () => {
    const source = { id: 'native', kind: 'local' as const, storage: 'native' as const, filePath: 'D:/music/song.wav', fileName: 'song.wav', name: 'song', description: '', isFavorite: false, createdAt: 1, updatedAt: 1 };
    await removeLocalFile(source);
    await expect(resolveSourceUrl(source)).rejects.toThrow('桌面版');
  });
});
