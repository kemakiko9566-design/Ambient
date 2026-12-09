import { useEffect, useRef, useState } from 'react';
import { AmbientMark, ChevronDown, Radio, Music2, Play, Pause, Volume2, VolumeX, Settings2, Waves, BarChart3, ArrowUpRight, GripHorizontal, Power, LoaderCircle, RotateCcw, X, Check, ExternalLink } from './icons';
import type { LucideIcon } from 'lucide-react';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { SourceLibrary } from './SourceLibrary';
import { SoundMixer } from './SoundMixer';
import { isAudible, useSystemAudio } from './systemAudio';

import { audioService } from './audio';
import { useAmbient } from './store';

import { changeMode, dragWindow, initializeWindow, setAlwaysOnTop } from './window';
import { Visualizer } from './Visualizer';


type Tab = 'now' | 'sources' | 'visualizer' | 'sound' | 'settings';
const statusLabel = { idle: '待播放', loading: '连接中', playing: '播放中', paused: '已暂停', error: '播放失败' };
function IconButton({ icon: Icon, label, onClick, disabled, className = '' }: { icon: LucideIcon; label: string; onClick: () => void; disabled?: boolean; className?: string }) {
  return <button className={`icon-button ${className}`} aria-label={label} title={label} onClick={(event) => { event.stopPropagation(); onClick(); }} disabled={disabled}><Icon size={16} aria-hidden="true" /></button>;
}
function PlayButton({ large = false, chooseSource }: { large?: boolean; chooseSource?: () => void }) {
  const { status, source } = useAmbient();
  return <IconButton icon={status === 'loading' ? LoaderCircle : status === 'playing' ? Pause : Play} label={!source ? '选择音乐并播放' : status === 'playing' ? '暂停' : status === 'loading' ? '取消加载' : '播放'} disabled={!source && !chooseSource} onClick={() => { if (source) void audioService.toggle(); else chooseSource?.(); }} className={`${large ? 'play-large' : 'play-small'} ${status === 'loading' ? 'spin' : ''}`} />;
}
function Status() {
  const { status, source } = useAmbient();
  return <span className={`status ${status}`}><i aria-hidden="true" />{status === 'playing' && source?.kind === 'radio' ? 'LIVE' : statusLabel[status]}</span>;
}
function Volume() {
  const { volume, muted } = useAmbient();
  return <div className="volume"><IconButton icon={muted || volume === 0 ? VolumeX : Volume2} label={muted ? '取消静音' : '静音'} onClick={() => audioService.mute()} /><input aria-label="音量" type="range" min="0" max="1" step="0.01" value={volume} onChange={(e) => audioService.volume(Number(e.target.value))} style={{ '--fill': `${volume * 100}%` } as React.CSSProperties} /><span>{muted ? '静音' : `${Math.round(volume * 100)}%`}</span></div>;
}
export function App() {
  const mixer = useSystemAudio();
  const state = useAmbient();
  const [previewScale, setPreviewScale] = useState(() => Math.min(2.5, Math.max(1, (window.innerWidth - 32) / 240)));
  const [tab, setTab] = useState<Tab>('now');
  const [systemReduced, setSystemReduced] = useState(false);

  const panel = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const dragOrigin = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const dragMoved = useRef(false);
  const dragCapture = useRef<Element | null>(null);
  const audibleCount = mixer.error ? 0 : (mixer.snapshot?.sessions.filter(isAudible).length ?? 0);

  useEffect(() => {
    if (isTauri()) return;
    const resize = () => setPreviewScale(Math.min(2.5, Math.max(1, (window.innerWidth - 32) / 240)));
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  useEffect(() => {
    void initializeWindow().catch(() => state.set({ error: '原生窗口初始化失败。' }));
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setSystemReduced(media.matches); update(); media.addEventListener('change', update);
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { void changeMode('collapsed'); return; }
      if (event.code === 'Space' && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLButtonElement)) { event.preventDefault(); void audioService.toggle(); }
    };
    window.addEventListener('keydown', keyboard);
    return () => { media.removeEventListener('change', update); window.removeEventListener('keydown', keyboard); };
  }, []);
  useEffect(() => {
    if (state.mode === 'expanded') panel.current?.focus();
    else panel.current?.querySelector<HTMLButtonElement>('.capsule-body')?.focus({ preventScroll: true });
  }, [state.mode]);
  useEffect(() => { if (content.current) content.current.scrollTop = 0; }, [tab]);
  useEffect(() => {
    if (state.mode !== 'expanded') return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !panel.current?.contains(event.target) &&
        !(event.target instanceof Element && event.target.closest('.error-banner'))) void changeMode('collapsed');
    };
    document.addEventListener('pointerdown', outside);
    return () => { document.removeEventListener('pointerdown', outside); };
  }, [state.mode]);

  const expand = () => { setTab('now'); void changeMode('expanded'); };
  const chooseSource = () => { setTab('sources'); void changeMode('expanded'); };
  async function quit() { audioService.stop(); if (isTauri()) await getCurrentWindow().close(); else state.set({ mode: 'collapsed', source: null }); }
  function beginDrag(event: React.PointerEvent) {
    if (event.button !== 0 || event.isPrimary === false) return;
    dragMoved.current = false;
    if ((event.target as Element).closest('button:not(.capsule-body):not(.island-toggle), input, textarea, select, a, [role="dialog"], [contenteditable="true"]')) return;
    dragOrigin.current = { x: event.clientX, y: event.clientY, moved: false };
    // Capture on the original target so a normal click still reaches its button.
    dragCapture.current = event.target as Element;
    dragCapture.current.setPointerCapture(event.pointerId);
  }
  function moveDrag(event: React.PointerEvent) {
    const origin = dragOrigin.current;
    if (!origin || origin.moved) return;
    if (Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 5) {
      origin.moved = true; dragMoved.current = true;
      if (dragCapture.current?.hasPointerCapture(event.pointerId)) dragCapture.current.releasePointerCapture(event.pointerId);
      dragCapture.current = null;
      void dragWindow().catch(() => state.set({ error: '窗口拖动失败。' })).finally(() => { dragOrigin.current = null; });
    }
  }
  const dragProps = {
    onPointerDown: beginDrag, onPointerMove: moveDrag,
    onPointerUp: () => { dragOrigin.current = null; dragCapture.current = null; },
    onPointerCancel: () => { dragOrigin.current = null; dragCapture.current = null; dragMoved.current = true; },
    onClickCapture: (event: React.MouseEvent) => { if (dragMoved.current && event.detail > 0) { event.preventDefault(); event.stopPropagation(); dragMoved.current = false; } },
  };

  return <main className={`${isTauri() ? 'native' : 'preview'} ${state.mode === 'expanded' ? 'mode-expanded' : ''} ${state.reducedMotion || systemReduced ? 'reduce-motion' : ''}`} style={!isTauri() ? { '--preview-scale': previewScale * .8, '--preview-layout-scale': previewScale } as React.CSSProperties : undefined}>
    {!isTauri() && <div className="preview-intro"><div className="wordmark"><AmbientMark size={23} /><span>ambient</span><span className="preview-badge">WEB PREVIEW</span></div><p>留一点空间，给音乐。</p><span>桌面上的安静陪伴</span></div>}
    <section ref={panel} tabIndex={-1} aria-label="Ambient 音乐播放器" className={`island ${state.mode} elsewhere-glass`} {...dragProps} onClick={(event) => { if (state.mode === 'collapsed' && !(event.target as Element).closest('button, a, input')) expand(); }}>
      {state.mode !== 'expanded' ? <>
        <div className="island-handle" title="拖动移动窗口"><AmbientMark size={19} aria-hidden="true" /></div>
        <button className="capsule-body" onClick={expand} aria-label="展开播放器" title={audibleCount > 1 ? `${audibleCount} 个声音同时播放，展开后进入声音管理` : '点击展开'} aria-expanded={false}><strong title={state.source?.name}>{state.source?.name ?? 'ambient'}</strong><span>{statusLabel[state.status]}{audibleCount > 1 && ` · ${audibleCount}个发声`}</span></button>
        <Visualizer compact />
        <PlayButton chooseSource={chooseSource} />
      </> : <>
        <header onClick={(event) => { if (!(event.target as Element).closest('button')) void changeMode('collapsed'); }} title="点击顶部收起 · 拖动移动窗口"><button className="wordmark island-toggle" onClick={() => void changeMode('collapsed')} aria-label="收起播放器" aria-expanded={true}><AmbientMark size={19} /><span>ambient</span></button><div className="header-drag" title="点击收起 · 拖动移动窗口"><GripHorizontal size={18} /></div><div className="header-actions"><IconButton icon={Settings2} label="设置" onClick={() => setTab('settings')} /><IconButton icon={ChevronDown} label="收起播放器" onClick={() => void changeMode('collapsed')} /></div></header>
        <nav aria-label="播放器导航">{([{ id: 'now', label: '正在播放' }, { id: 'sources', label: '音源' }, { id: 'sound', label: '声音' }, { id: 'visualizer', label: '可视化' }] as const).map((item) => <button key={item.id} className={tab === item.id ? 'active' : ''} aria-current={tab === item.id ? 'page' : undefined} onClick={() => setTab(item.id)}>{item.label}</button>)}</nav>
        <div className="content" ref={content}>
          {tab === 'now' && <div className="now-playing"><div className="eyebrow">YOUR MOMENT, YOUR SOUND <Status /></div><div className="track-icon">{state.source?.kind === 'local' ? <Music2 size={28} /> : <Radio size={28} />}</div><h1 title={state.source?.name}>{state.source?.name ?? '找一个喜欢的声音'}</h1><p>{state.source?.description ?? '从网络电台或你的本地音乐开始'}</p><div className="wave-stage"><Visualizer ambient />{state.status === 'loading' && <span className="loading-caption">正在连接音源…</span>}</div><div className="play-controls"><span className="source-kind">{state.source?.kind === 'radio' ? '网络电台' : state.source?.kind === 'local' ? '本地音乐' : '尚未选择音源'}</span><PlayButton large chooseSource={chooseSource} /><IconButton icon={ArrowUpRight} label="选择音源" onClick={() => setTab('sources')} /></div>{!state.source && <button className="text-action" onClick={() => setTab('sources')}>探索音源 <ArrowUpRight size={13} /></button>}{state.status === 'playing' && !state.analysisAvailable && <p className="analysis-note">此音源或环境暂不支持音频分析，播放继续。</p>}</div>}
          {tab === 'sources' && <SourceLibrary onPlay={() => setTab('now')} />}
          {tab === 'sound' && <SoundMixer mixer={mixer} />}
          {tab === 'visualizer' && <div className="visual-settings"><span className="eyebrow">SEE THE SOUND</span><h2>声音的形状</h2><p className="section-description">从真实音频中，捕捉每一次起伏。</p><div className="visual-options">{([{ value: 'waveform', label: '波形', description: '连续的声音轨迹', icon: Waves }, { value: 'spectrum', label: '频谱', description: '从低频到高频的能量', icon: BarChart3 }] as const).map(({ value, label, description, icon: Icon }) => <button className={state.visualMode === value ? 'chosen' : ''} key={value} onClick={() => state.set({ visualMode: value })} aria-pressed={state.visualMode === value}><Icon size={25} /><strong>{label}</strong><small>{description}</small>{state.visualMode === value && <Check size={13} className="option-check" />}</button>)}</div><div className="visual-preview"><span className="eyebrow">实时预览</span><Visualizer ambient /></div><p className="analysis-note">{state.analysisAvailable ? '已连接实时音频分析 · 默认 30 FPS' : '播放支持分析的音源后显示实时数据。'}<br />暂停时平滑归于静止。</p></div>}
          {tab === 'settings' && <div className="settings"><span className="eyebrow">MAKE YOURSELF AT HOME</span><h2>一点小调整</h2><label className="setting-row"><span><strong>窗口置顶</strong><small>让音乐控制始终触手可及</small></span><input type="checkbox" checked={state.alwaysOnTop} onChange={(e) => void setAlwaysOnTop(e.target.checked)} /></label><label className="setting-row"><span><strong>减少动态效果</strong><small>{systemReduced ? '系统已启用减少动态效果' : '使用静态音频图形和简化过渡'}</small></span><input type="checkbox" checked={state.reducedMotion} onChange={(e) => state.set({ reducedMotion: e.target.checked })} /></label><div className="keyboard-hints"><span>播放 / 暂停 <kbd>Space</kbd></span><span>收缩播放器 <kbd>Esc</kbd></span></div><p className="settings-note">启动后等待你的操作，不自动播放。<br />收缩和切换界面时，音乐继续。</p><button className="quit-button" onClick={() => void quit()}><Power size={15} />退出并停止播放</button><span className="version">Ambient 1.2.0 · Windows desktop</span></div>}
        </div>
        <footer><div className="footer-transport"><PlayButton chooseSource={chooseSource} /><Volume /></div><div className="footer-label"><span className="quiet-dot" />LESS UI. LESS NOISE. MORE FLOW.</div></footer>
      </>}
    </section>
    {state.error && <div className={`error-banner ${isTauri() && state.mode !== 'expanded' ? 'compact-error' : ''}`} role="alert"><span>{state.error}</span>{state.status === 'error' && <IconButton icon={RotateCcw} label="重试播放" onClick={() => void audioService.toggle()} />}<IconButton icon={X} label="关闭提示" onClick={() => state.set({ error: null })} /></div>}
    {!isTauri() && <div className="preview-footer"><span>单窗口 · 双音源 · 实时音频</span><a href="https://www.radio-browser.info/" target="_blank" rel="noreferrer">电台目录：Radio Browser <ExternalLink size={11} /></a></div>}
  </main>;
}



