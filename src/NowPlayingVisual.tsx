import { useEffect, useId, useRef, useState } from 'react';
import { BarChart3, Check, ChevronDown, Waves } from './icons';
import { useAmbient } from './store';
import { Visualizer } from './Visualizer';

const modes = [
  { value: 'waveform', label: '波形', icon: Waves },
  { value: 'spectrum', label: '频谱', icon: BarChart3 },
] as const;

export function NowPlayingVisual() {
  const { visualMode, status, analysisAvailable, set } = useAmbient();
  const [open, setOpen] = useState(false);
  const control = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const choices = useRef<HTMLDivElement>(null);
  const id = useId();
  const label = modes.find((mode) => mode.value === visualMode)!.label;

  useEffect(() => {
    if (!open) return;
    choices.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !control.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault(); event.stopPropagation();
      setOpen(false); trigger.current?.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', escape, true);
    };
  }, [open]);

  return <div ref={control} className="visual-control">
    <button ref={trigger} type="button" className="wave-stage visual-trigger" title="点击切换波形或频谱"
      aria-label={`切换可视化，当前为${label}`} aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => setOpen(!open)}>
      <Visualizer ambient />
      <span className="visual-switch-hint" aria-hidden="true"><ChevronDown size={14} /></span>
      {status === 'loading' && <span className="loading-caption">正在连接音源…</span>}
      {status === 'playing' && !analysisAvailable && <span className="loading-caption" title="当前图形仅指示播放状态，不代表实时频谱">播放状态</span>}
    </button>
    {open && <div ref={choices} id={id} className="visual-choices" role="group" aria-label="可视化样式">
      {modes.map(({ value, label: optionLabel, icon: Icon }) => <button type="button" key={value}
        aria-pressed={visualMode === value} onClick={() => {
          set({ visualMode: value }); setOpen(false); trigger.current?.focus({ preventScroll: true });
        }}>
        <Icon size={16} /><span>{optionLabel}</span><Check size={12} className="visual-choice-check" aria-hidden="true" />
      </button>)}
    </div>}
  </div>;
}
