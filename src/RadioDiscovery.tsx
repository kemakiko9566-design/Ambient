import { useEffect, useState } from 'react';
import { Heart, LoaderCircle, Play, Radio, RotateCcw } from './icons';
import { searchRadioDirectory } from './radioDirectory';
import { useLibrary } from './library';
import { audioService } from './audio';
import type { RadioSource } from './types';

export function RadioDiscovery({ onPlay }: { onPlay: () => void }) {
  const { sources, add, favorite } = useLibrary();
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [page, setPage] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [results, setResults] = useState<RadioSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(''); setResults([]);
    const timer = setTimeout(() => {
      void searchRadioDirectory({ name, tag, offset: page * 30 }, controller.signal)
        .then((items) => { if (!controller.signal.aborted) setResults(items); })
        .catch((failure) => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : '电台目录加载失败。'); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [name, tag, page, refresh]);
  const savedSource = (item: RadioSource) => sources.find((source) => source.kind === 'radio' && (source.id === item.id || source.url === item.url));
  const play = (item: RadioSource) => {
    const saved = savedSource(item) ?? item;
    add(saved); void audioService.select(saved.id); onPlay();
  };
  return <div className="radio-discovery">
    <div className="discovery-toolbar"><span>发现新的声音</span><button className="row-button" aria-label="刷新电台" title="刷新电台" onClick={() => { setPage(0); setRefresh((value) => value + 1); }}><RotateCcw size={14} /></button></div>
    <input className="search" aria-label="联网搜索电台" placeholder="联网搜索电台名称…" value={name} onChange={(event) => { setName(event.target.value); setPage(0); }} />
    <div className="type-filters discovery-tags" aria-label="电台风格">{[{ value: '', label: '全部' }, { value: 'ambient', label: '氛围' }, { value: 'chillout', label: '放松' }, { value: 'jazz', label: '爵士' }, { value: 'classical', label: '古典' }].map((item) => <button key={item.value} className={tag === item.value ? 'selected' : ''} aria-pressed={tag === item.value} onClick={() => { setTag(item.value); setPage(0); }}>{item.label}</button>)}</div>
    <div className="library-list" aria-busy={loading}>
      {loading ? <div className="library-empty" role="status"><LoaderCircle size={22} className="spin" /><span>正在获取电台…</span></div> : error ? <div className="library-empty" role="alert"><span>{error}</span><button className="secondary-button" onClick={() => setRefresh((value) => value + 1)}>重试</button></div> : <>
        {results.map((item) => {
          const saved = savedSource(item);
          return <article className="source-row" key={item.id} aria-label={item.name}><div className="source-line">
            <button className="source-main" aria-label={`播放 ${item.name}`} onClick={() => play(item)}><span className="source-symbol"><Radio size={17} /></span><span className="source-info"><strong>{item.name}</strong><small title={item.description}>{item.description || '网络电台'}</small></span></button>
            <div className="source-actions"><button className={`row-button favorite-button ${saved?.isFavorite ? 'favorited' : ''}`} aria-label={`${saved?.isFavorite ? '取消收藏' : '收藏'} ${item.name}`} onClick={() => { if (saved) favorite(saved.id); else add({ ...item, isFavorite: true }); }}><Heart size={14} fill={saved?.isFavorite ? 'currentColor' : 'none'} /></button><button className="row-button" aria-label={`播放 ${item.name}`} onClick={() => play(item)}><Play size={15} /></button></div>
          </div></article>;
        })}
        {!results.length && <div className="library-empty"><span>没有找到可播放的电台，试试其他名称或风格。</span></div>}
        <div className="discovery-pages"><button disabled={page === 0} onClick={() => setPage((value) => value - 1)}>上一页</button><span>第 {page + 1} 页</span><button onClick={() => setPage((value) => value + 1)}>下一页</button></div>
      </>}
    </div>
    <p className="directory-credit">电台目录由 <a href="https://www.radio-browser.info/" target="_blank" rel="noreferrer">Radio Browser</a> 提供 · 播放或收藏后保存在我的音源</p>
  </div>;
}
