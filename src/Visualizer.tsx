import { useEffect, useRef, useState } from 'react';
import { audioService } from './audio';
import { useAmbient } from './store';
import type { VisualMode } from './types';
import { drawSoundField, soundEnergy } from './soundField';
import { useDockSleeping } from './dockingView';

export function Visualizer({ compact = false, mode, ambient = false }: { compact?: boolean; mode?: VisualMode; ambient?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const sleeping = useDockSleeping();
  // Retain the last actual samples across playing -> paused effect transitions.
  const samples = useRef({ wave: new Float32Array(160), spectrum: new Float32Array(32) });
  const fieldEnergy = useRef(0);
  const { status, visualMode, reducedMotion, analysisAvailable } = useAmbient();
  const displayMode = mode ?? visualMode;
  const [systemReduced, setSystemReduced] = useState(false);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setSystemReduced(preference.matches);
    update(); preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (sleeping) return;
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let frame = 0, last = 0, intersecting = true, failed = false;
    const analyser = audioService.getAnalyser();
    const time = new Uint8Array(analyser?.fftSize ?? 2048);
    const frequency = new Uint8Array(analyser?.frequencyBinCount ?? 1024);
    const spectrumCount = compact ? 8 : 24;
    const saved = displayMode === 'waveform' ? samples.current.wave : samples.current.spectrum;
    if (displayMode === 'spectrum' && compact) saved.fill(0, spectrumCount);
    const active = status === 'playing' && analysisAvailable && analyser && !reducedMotion && !systemReduced;
    const playbackIndicator = status === 'playing' && (!analysisAvailable || !analyser) && !reducedMotion && !systemReduced;
    const visible = () => !document.hidden && intersecting;
    const cancel = () => { if (frame) cancelAnimationFrame(frame); frame = 0; };
    const schedule = () => { if (!frame && visible()) frame = requestAnimationFrame(draw); };
    const draw = (now: number) => {
      frame = 0;
      if (!visible()) return;
      const interval = compact ? 66 : 33;
      if (last && now - last < interval) { schedule(); return; }
      const elapsed = last ? Math.min(100, now - last) : 33; last = now;
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!width || !height) return;
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, width, height);
      if (active && !failed) {
        try {
          if (displayMode === 'waveform') analyser.getByteTimeDomainData(time);
          else analyser.getByteFrequencyData(frequency);
        } catch { failed = true; useAmbient.getState().set({ analysisAvailable: false }); }
      }
      const reading = active && !failed;
      const decayTime = displayMode === 'spectrum' ? 220 : 70;
      const decay = reducedMotion || systemReduced ? 0 : Math.exp(-elapsed / decayTime);
      if (ambient) {
        const target = reading ? soundEnergy(displayMode === 'waveform' ? time : frequency, displayMode === 'waveform' ? 'time' : 'frequency') : 0;
        const response = 1 - Math.exp(-elapsed / (target > fieldEnergy.current ? 65 : 120));
        fieldEnergy.current = reducedMotion || systemReduced ? 0 : fieldEnergy.current + (target - fieldEnergy.current) * response;
        drawSoundField(ctx, width, height, fieldEnergy.current);
      }
      ctx.strokeStyle = '#c4b5fd'; ctx.fillStyle = compact ? '#c4b5fd' : '#a78bfa'; ctx.lineWidth = compact ? 1.5 : 1.7;
      if (displayMode === 'waveform') {
        ctx.beginPath();
        for (let i = 0; i < saved.length; i++) {
          const real = (time[Math.floor(i * time.length / saved.length)] - 128) / 128;
          saved[i] = reading ? Math.max(-.95, Math.min(.95, real * 1.6)) : playbackIndicator
            ? Math.sin(i / (saved.length - 1) * Math.PI * 4 + now / 850) * .18 * Math.sin(i / (saved.length - 1) * Math.PI)
            : saved[i] * decay;
          const x = i * width / (saved.length - 1), y = height / 2 + saved[i] * height * .42;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else {
        const count = spectrumCount;
        const gap = 4;
        const barWidth = Math.max(1, (width - (count - 1) * gap) / count);
        for (let i = 0; i < count; i++) {
          const start = Math.floor(Math.pow(frequency.length, i / count));
          const end = Math.max(start + 1, Math.floor(Math.pow(frequency.length, (i + 1) / count)));
          let sum = 0; for (let bin = start; bin < end; bin++) sum += frequency[bin] ?? 0;
          const target = reading ? sum / (end - start) / 255 : playbackIndicator
            ? .18 + .22 * (1 + Math.sin(now / 650 + i * .8)) / 2 : 0;
          const responseTime = target > saved[i] ? 150 : 300;
          const response = 1 - Math.exp(-elapsed / responseTime);
          saved[i] = reading || playbackIndicator ? saved[i] + (target - saved[i]) * response : saved[i] * decay;
          const barHeight = Math.max(compact ? 3 : 2, saved[i] * height * .85);
          ctx.beginPath(); ctx.roundRect(i * (barWidth + gap), (height - barHeight) / 2, barWidth, barHeight, Math.min(2, barWidth / 2)); ctx.fill();
        }
      }
      const energy = saved.reduce((sum, value) => sum + Math.abs(value), 0);
      if (reading || playbackIndicator || energy > .02 || (ambient && fieldEnergy.current > .002)) schedule();
      else { saved.fill(0); fieldEnergy.current = 0; }
    };
    const visibility = () => { cancel(); last = 0; schedule(); };
    document.addEventListener('visibilitychange', visibility);
    const observer = new IntersectionObserver(([entry]) => { intersecting = entry.isIntersecting; visibility(); });
    observer.observe(canvas);
    const resize = new ResizeObserver(() => { last = 0; schedule(); }); resize.observe(canvas);
    schedule();
    return () => { cancel(); observer.disconnect(); resize.disconnect(); document.removeEventListener('visibilitychange', visibility); };
  }, [status, displayMode, compact, reducedMotion, systemReduced, analysisAvailable, ambient, sleeping]);
  const label = status === 'playing' && !analysisAvailable
    ? `${reducedMotion || systemReduced ? '静态播放状态' : '播放状态动画'}（非实时频谱）`
    : displayMode === 'waveform' ? '实时音频波形' : '实时音频频谱';
  return <canvas ref={ref} className={compact ? 'visualizer compact' : 'visualizer'} aria-label={label} title={label} role="img" />;
}
