import { isTauri } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { readFile } from '@tauri-apps/plugin-fs';
import { localMime } from './sources';
import { describeLocal, useLibrary } from './library';
import type { LocalSource, Source } from './types';

let database: Promise<IDBDatabase> | null = null;
function fileDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('ambient-local-files', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onsuccess = () => { request.result.onversionchange = () => { request.result.close(); database = null; }; resolve(request.result); };
    request.onerror = () => { database = null; reject(new Error('浏览器文件存储不可用，请检查站点存储权限。')); };
    request.onblocked = () => { database = null; reject(new Error('文件存储被其他页面占用，请关闭其他 Ambient 页面后重试。')); };
  });
  return database;
}
async function accessFile<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await fileDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('files', mode);
    const request = action(transaction.objectStore('files'));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = transaction.onabort = () => reject(new Error('文件存储失败，可能是空间不足或站点存储不可用。'));
  });
}
export const browserFiles = {
  put: (id: string, file: Blob) => accessFile('readwrite', (store) => store.put(file, id)),
  get: (id: string): Promise<Blob | undefined> => accessFile('readonly', (store) => store.get(id)),
  remove: (id: string) => accessFile('readwrite', (store) => store.delete(id)),
};

export interface ImportResult { added: number; duplicates: number; errors: string[]; }
export async function importBrowserFiles(files: File[]): Promise<ImportResult> {
  const result: ImportResult = { added: 0, duplicates: 0, errors: [] };
  for (const file of files) {
    try {
      localMime(file.name);
      if (!file.size) throw new Error('文件为空。');
      const existing = useLibrary.getState().sources.find((source) => source.kind === 'local' && source.storage === 'browser' && source.fileName === file.name && source.size === file.size && source.lastModified === file.lastModified);
      if (existing?.kind === 'local' && existing.fileRef) {
        if (await browserFiles.get(existing.fileRef)) result.duplicates++;
        else { await browserFiles.put(existing.fileRef, file); result.added++; }
        continue;
      }
      const id = crypto.randomUUID(), now = Date.now();
      await browserFiles.put(id, file);
      const source: LocalSource = { id, kind: 'local', storage: 'browser', fileRef: id, name: file.name, fileName: file.name,
        size: file.size, lastModified: file.lastModified, description: '', isFavorite: false, createdAt: now, updatedAt: now };
      source.description = describeLocal(source);
      useLibrary.getState().add(source); result.added++;
    } catch (error) { result.errors.push(`${file.name}：${error instanceof Error ? error.message : '导入失败。'}`); }
  }
  return result;
}
export async function importNativeFiles(): Promise<ImportResult | null> {
  const selected = await open({ multiple: true, directory: false, filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg'] }] });
  if (!selected) return null;
  const result: ImportResult = { added: 0, duplicates: 0, errors: [] };
  for (const filePath of typeof selected === 'string' ? [selected] : selected) {
    try {
      const fileName = filePath.split(/[\\/]/).pop() ?? '本地音频'; localMime(fileName);
      if (useLibrary.getState().sources.some((source) => source.kind === 'local' && source.filePath === filePath)) { result.duplicates++; continue; }
      const now = Date.now();
      useLibrary.getState().add({ id: crypto.randomUUID(), kind: 'local', storage: 'native', filePath, fileName, name: fileName,
        description: fileName, isFavorite: false, createdAt: now, updatedAt: now }); result.added++;
    } catch (error) { result.errors.push(error instanceof Error ? error.message : '文件导入失败。'); }
  }
  return result;
}
export async function resolveSourceUrl(source: Source): Promise<{ url: string; owned: boolean }> {
  if (source.kind === 'radio') return { url: source.url, owned: false };
  let blob: Blob | undefined;
  if (source.storage === 'native') {
    if (!isTauri() || !source.filePath) throw new Error('此音源需要在桌面版播放。');
    try { const bytes = await readFile(source.filePath); blob = new Blob([bytes], { type: localMime(source.fileName) }); }
    catch { throw new Error('文件不存在或没有访问权限，请移除后重新选择文件。'); }
  } else {
    if (!source.fileRef) throw new Error('文件引用无效，请重新导入。');
    blob = await browserFiles.get(source.fileRef);
    if (!blob) throw new Error('浏览器保存的文件已丢失，请重新导入。');
    blob = blob.slice(0, blob.size, localMime(source.fileName));
  }
  if (!blob.size) throw new Error('文件为空，无法播放。');
  return { url: URL.createObjectURL(blob), owned: true };
}
export async function removeLocalFile(source: Source) {
  // A native library removal only drops metadata, never the original file.
  if (source.kind === 'local' && source.storage === 'browser' && source.fileRef) await browserFiles.remove(source.fileRef);
}
