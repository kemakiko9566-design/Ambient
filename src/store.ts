import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { IslandMode, PlaybackError, PlaybackStatus, Source, VisualMode } from './types';

interface AmbientState {
  mode: IslandMode; status: PlaybackStatus; source: Source | null; error: string | null;
  analysisAvailable: boolean; volume: number; muted: boolean; visualMode: VisualMode;
  errorKind: PlaybackError;
  alwaysOnTop: boolean; reducedMotion: boolean;
  set: (value: Partial<Omit<AmbientState, 'set'>>) => void;
}
export const useAmbient = create<AmbientState>()(persist((set) => ({
  mode: 'collapsed', status: 'idle', source: null, error: null, analysisAvailable: false,
  volume: 0.65, muted: false, visualMode: 'spectrum', alwaysOnTop: true, reducedMotion: false, errorKind: null,
  set: (value) => set(value),
}), { name: 'ambient-preferences-v1', version: 1,
  migrate: (persisted) => ({
    ...(persisted as Pick<AmbientState, 'volume' | 'muted' | 'visualMode' | 'alwaysOnTop' | 'reducedMotion'>),
    visualMode: 'spectrum' as const,
  }),
  partialize: (s) => ({
  volume: s.volume, muted: s.muted, visualMode: s.visualMode, alwaysOnTop: s.alwaysOnTop,
  reducedMotion: s.reducedMotion,
}) }));
