import { useEffect, useRef, useState } from 'react';
import { AudioLines, Heart, LoaderCircle, MoreHorizontal, Music2, Pause, Pencil, Play, Plus, Radio, Trash2, Upload, X } from './icons';
import { isTauri } from '@tauri-apps/api/core';
import { audioService } from './audio';
import { useAmbient } from './store';
import { filterSources, newRadio, useLibrary } from './library';
import { deleteSource, editSource } from './libraryActions';
import { importBrowserFiles, importNativeFiles } from './localFiles';
import type { ImportResult } from './localFiles';
import type { Source } from './types';
import { RadioDiscovery } from './RadioDiscovery';

function Dialog({ title, children, close }: { title: string; children: React.ReactNode; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const previousFocus = useRef(document.activeElement as HTMLElement | null);
  useEffect(() => {
    (ref.current?.querySelector<HTMLElement>('input:not([type=file])') ?? ref.current?.querySelector<HTMLElement>('button'))?.focus();
    return () => previousFocus.current?.focus();
  }, []);
  return <div className="dialog-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget) close(); }}>
    <div ref={ref} className="source-dialog" role="dialog" aria-modal="true" aria-label={title} onKeyDown={(event) => {
      event.stopPropagation();
      if (event.key === 'Escape') { close(); return; }
      if (event.key === 'Tab') {
        const targets = Array.from(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not([type=file]):not(:disabled),[tabindex="0"]') ?? []);
        const first = targets[0], last = targets[targets.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    }}>
      <div className="dialog-header"><h3>{title}</h3><button className="icon-button" title="关闭弹窗" aria-label="关闭弹窗" onClick={close}><X size={16} /></button></div>
      {children}
    </div>
  </div>;
}
export function SourceLibrary({ onPlay }: { onPlay: () => void }) {
  const [view, setView] = useState<'discover' | 'library'>('discover');
  const { sources, favorite } = useLibrary();
  const { source: current, status } = useAmbient();
  const [kind, setKind] = useState<'all' | 'radio' | 'local'>('all');
  const [favorites, setFavorites] = useState(false);
  const [query, setQuery] = useState('');
  const [menu, setMenu] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'add' | 'edit' | 'delete' | null>(null);
  const [target, setTarget] = useState<Source | null>(null);
  const [addKind, setAddKind] = useState<'radio' | 'local'>('radio');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const operation = useRef(false);
  useEffect(() => {
    const outside = (event: PointerEvent) => { if (!(event.target as HTMLElement).closest('[data-source-menu]')) setMenu(null); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && menu) { event.stopPropagation(); setMenu(null); } };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape, true);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape, true); };
  }, [menu]);
  useEffect(() => () => { if (noticeTimer.current) clearTimeout(noticeTimer.current); }, []);
  const notify = (message: string) => {
    setNotice(message); if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(''), 5500);
  };
  const play = (source: Source) => {
    if (current?.id === source.id && ['playing', 'paused', 'loading'].includes(status)) void audioService.toggle();
    else void audioService.select(source.id);
    onPlay();
  };
  const close = () => { if (!operation.current) { setDialog(null); setError(''); } };
  const edit = (source: Source) => {
    setTarget(source); setName(source.name); setUrl(source.kind === 'radio' ? source.url : ''); setError(''); setMenu(null); setDialog('edit');
  };
  function saveRadio(playAfter: boolean) {
    try {
      const source = dialog === 'edit' && target ? editSource(target.id, { name, ...(target.kind === 'radio' ? { url } : {}) }) : newRadio(name, url);
      if (dialog === 'add') useLibrary.getState().add(source);
      setDialog(null); setView('library'); setError(''); notify(dialog === 'edit' ? '音源已更新。' : '电台已添加，播放后确认音源可用。');
      if (playAfter) { void audioService.select(source.id); onPlay(); }
    } catch (failure) { setError(failure instanceof Error ? failure.message : '保存失败。'); }
  }
  function finishImport(result: ImportResult | null) {
    if (!result) return;
    if (result.added || result.duplicates) {
      notify(`${result.added ? `已导入 ${result.added} 个文件。` : ''}${result.duplicates ? `已跳过 ${result.duplicates} 个重复文件。` : ''}`);
    }
    if (result.errors.length) setError(result.errors.join('\n'));
    else if (result.added || result.duplicates) { setDialog(null); setView('library'); setKind('local'); setFavorites(false); setQuery(''); }
  }
  async function importFiles(files?: File[]) {
    if (operation.current) return;
    if (!files && !isTauri()) { fileInput.current?.click(); return; }
    operation.current = true; setBusy(true); setError('');
    try { finishImport(files ? await importBrowserFiles(files) : await importNativeFiles()); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '导入失败。'); }
    finally { operation.current = false; setBusy(false); }
  }
  async function confirmDelete() {
    if (!target || operation.current) return;
    operation.current = true; setBusy(true); setError('');
    try { await deleteSource(target.id); setDialog(null); notify('音源已移除，原始文件保留。'); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '移除失败。'); }
    finally { operation.current = false; setBusy(false); }
  }
  const list = filterSources(sources, query, kind, favorites);
  return <div className="source-library">
    <div className="section-title"><div><span className="eyebrow">LESS NOISE. MORE FLOW.</span><h2>音源</h2></div><button className="add-source icon-button" aria-label="添加音源" title="添加音源" onClick={() => { setTarget(null); setName(''); setUrl(''); setError(''); setDialog('add'); }}><Plus size={19} /></button></div>
    <div className="segmented source-views"><button className={view === 'discover' ? 'selected' : ''} aria-pressed={view === 'discover'} onClick={() => setView('discover')}>发现电台</button><button className={view === 'library' ? 'selected' : ''} aria-pressed={view === 'library'} onClick={() => setView('library')}>我的音源</button></div>
    {view === 'discover' ? <RadioDiscovery onPlay={onPlay} /> : <>
    <input className="search" placeholder="搜索音源名称…" aria-label="搜索音源" value={query} onChange={(event) => setQuery(event.target.value)} />
    <div className="library-filters"><div className="type-filters" aria-label="音源类型筛选">{([{ value: 'all', label: '全部' }, { value: 'radio', label: '网络电台' }, { value: 'local', label: '本地音乐' }] as const).map(({ value, label }) => <button key={value} className={kind === value ? 'selected' : ''} aria-pressed={kind === value} onClick={() => setKind(value)}>{label}</button>)}</div><button className={`favorite-filter ${favorites ? 'selected' : ''}`} aria-pressed={favorites} title="我的收藏" onClick={() => setFavorites(!favorites)}><Heart size={12} fill={favorites ? 'currentColor' : 'none'} />我的收藏</button></div>
    <div className="library-list">
      {list.map((item) => {
        const selected = current?.id === item.id, playing = selected && status === 'playing', loading = selected && status === 'loading';
        const Icon = item.kind === 'radio' ? Radio : Music2;
        return <article key={item.id} className={`source-row ${selected ? 'current' : ''}`} aria-label={item.name}>
          <div className="source-line"><button className="source-main" onClick={() => play(item)} aria-label={`播放 ${item.name}`}><span className="source-symbol">{playing ? <AudioLines size={17} /> : <Icon size={17} />}</span><span className="source-info"><strong>{item.name}</strong><small title={item.kind === 'local' ? item.filePath ?? item.description : item.url}>{selected ? `${loading ? '连接中 · ' : playing ? '播放中 · ' : status === 'paused' ? '已暂停 · ' : status === 'error' ? '播放失败 · ' : ''}` : ''}{item.description}</small></span></button>
          <div className="source-actions" data-source-menu><button className={`row-button favorite-button ${item.isFavorite ? 'favorited' : ''}`} aria-label={`${item.isFavorite ? '取消收藏' : '收藏'} ${item.name}`} title={item.isFavorite ? '取消收藏' : '收藏'} onClick={() => favorite(item.id)}><Heart size={14} fill={item.isFavorite ? 'currentColor' : 'none'} /></button><button className={`row-button ${loading ? 'spin' : ''}`} aria-label={`${playing ? '暂停' : loading ? '取消加载' : '播放'} ${item.name}`} title={playing ? '暂停' : loading ? '取消加载' : '播放'} onClick={() => play(item)}>{loading ? <LoaderCircle size={15} /> : playing ? <Pause size={15} /> : <Play size={15} />}</button><button className="row-button" aria-label={`更多操作 ${item.name}`} title="更多操作" aria-expanded={menu === item.id} onClick={() => setMenu(menu === item.id ? null : item.id)}><MoreHorizontal size={17} /></button></div></div>
          {menu === item.id && <div className="row-menu" data-source-menu><button onClick={() => edit(item)}><Pencil size={12} />{item.kind === 'local' ? '编辑名称' : '编辑音源'}</button><button className="remove-action" onClick={() => { setTarget(item); setError(''); setMenu(null); setDialog('delete'); }}><Trash2 size={12} />移除音源</button></div>}
        </article>;
      })}
      {!list.length && <div className="library-empty"><Music2 size={24} /><strong>{!sources.length ? '留一点空间，给喜欢的声音' : query ? '没有找到匹配的音源' : favorites ? '还没有收藏的音源' : '这里还没有音源'}</strong><span>{query ? '换个名称试试。' : favorites ? '点击音源旁的心形图标，留住喜欢的声音。' : '添加一个电台，或导入你的本地音乐。'}</span>{!query && !favorites && <button className="text-action" onClick={() => { setName(''); setUrl(''); setDialog('add'); }}>+ 添加音源</button>}</div>}
    </div>
    </>}
    {notice && <div className="library-notice" role="status">{notice}</div>}
    {dialog && <Dialog title={dialog === 'add' ? '添加音源' : dialog === 'edit' ? '编辑音源' : '移除音源'} close={close}>
      {dialog === 'delete' ? <><p className="delete-description">移除「{target?.name}」？</p><p className="dialog-note">只从我的音源中移除，原始音乐文件不会被删除。{current?.id === target?.id ? '当前播放将停止。' : ''}</p>{error && <p role="alert" className="form-error">{error}</p>}<div className="dialog-buttons"><button className="secondary-button" disabled={busy} onClick={close}>取消</button><button className="danger-button" disabled={busy} onClick={() => void confirmDelete()}>{busy ? '正在移除…' : '确认移除'}</button></div></> : <>
        {dialog === 'add' && <div className="segmented"><button className={addKind === 'radio' ? 'selected' : ''} disabled={busy} onClick={() => { setAddKind('radio'); setError(''); }}><Radio size={14} />网络电台</button><button className={addKind === 'local' ? 'selected' : ''} disabled={busy} onClick={() => { setAddKind('local'); setError(''); }}><Music2 size={14} />本地音乐</button></div>}
        {dialog === 'add' && addKind === 'local' ? <div className="import-dialog"><Upload size={26} /><h4>把你的音乐带进来</h4><p>可一次选择多个文件。导入后，点击音源播放。</p><button className="primary-button" disabled={busy} onClick={() => void importFiles()}><Upload size={14} />{busy ? '正在导入…' : '选择音频文件'}</button><span>MP3 · WAV · FLAC · AAC · M4A · OGG</span><p className="dialog-note">{isTauri() ? '保存文件路径，原始文件保留在原位置。' : '文件保存在当前浏览器中；清除站点数据后需重新导入。'}</p>{error && <p className="form-error" role="alert">{error}</p>}</div> : <form onSubmit={(event) => { event.preventDefault(); saveRadio(false); }}>
          <label className="form-field">{target?.kind === 'local' && dialog === 'edit' ? '音源名称' : '电台名称'}<input value={name} maxLength={120} onChange={(event) => setName(event.target.value)} placeholder="给这个声音起个名字" autoComplete="off" /></label>
          {(dialog === 'add' || target?.kind === 'radio') && <label className="form-field">Stream URL<input type="text" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://…" autoComplete="off" spellCheck={false} /><span>使用直接音频流地址。保存后播放以确认音源可用。</span></label>}
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="dialog-buttons"><button type="button" className="secondary-button" onClick={close}>取消</button><button className="primary-button" type="submit">保存</button>{(dialog === 'add' || target?.kind === 'radio') && <button className="secondary-button" type="button" onClick={() => saveRadio(true)}>保存并播放</button>}</div>
        </form>}
      </>}
    </Dialog>}
    <input type="file" multiple accept=".mp3,.wav,.flac,.aac,.m4a,.ogg" hidden ref={fileInput} onChange={(event) => { const files = Array.from(event.target.files ?? []); event.target.value = ''; if (files.length) void importFiles(files); }} />
  </div>;
}
