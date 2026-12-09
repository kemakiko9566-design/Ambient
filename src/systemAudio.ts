import { useCallback, useEffect, useRef, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';

export interface SystemAudioSession {
  deviceId: string;
  deviceName: string;
  sessionId: string;
  processId: number;
  name: string;
  active: boolean;
  peak: number;
  volume: number;
  muted: boolean;
}

export interface SystemAudioSnapshot {
  sessions: SystemAudioSession[];
  warnings: string[];
  canRestore: boolean;
}

export function isAudible(session: SystemAudioSession) {
  return session.active && !session.muted && session.volume > 0 && session.peak > .001;
}

export function useSystemAudio() {
  const [snapshot, setSnapshot] = useState<SystemAudioSnapshot | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const alive = useRef(false);
  const revision = useRef(0);
  const requestSequence = useRef(0);
  const mutating = useRef(false);

  const refresh = useCallback(async () => {
    if (!isTauri() || mutating.current) return;
    const current = revision.current;
    const request = ++requestSequence.current;
    try {
      const next = await invoke<SystemAudioSnapshot>('list_audio_sessions');
      if (alive.current && current === revision.current && request === requestSequence.current && !mutating.current) {
        setSnapshot(next); setError('');
      }
    } catch (failure) {
      if (alive.current && current === revision.current && request === requestSequence.current) setError(String(failure));
    }
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    alive.current = true;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (!document.hidden) await refresh();
      if (!disposed) timer = setTimeout(poll, 1000);
    };
    void poll();
    return () => { disposed = true; alive.current = false; revision.current++; clearTimeout(timer); };
  }, [refresh]);

  const perform = useCallback(async (command: string, args?: Record<string, unknown>) => {
    if (mutating.current) return;
    mutating.current = true; revision.current++; setBusy(true);
    try {
      await invoke<void>(command, args);
      mutating.current = false;
      await refresh();
    } catch (failure) {
      if (alive.current) setError(String(failure));
    } finally {
      mutating.current = false;
      if (alive.current) setBusy(false);
    }
  }, [refresh]);

  return {
    snapshot, error, busy, refresh,
    setSession: (session: SystemAudioSession, changes: { volume?: number; muted?: boolean }) => perform('set_audio_session', {
      deviceId: session.deviceId, sessionId: session.sessionId,
      volume: changes.volume ?? null, muted: changes.muted ?? null,
    }),
    solo: (session: SystemAudioSession) => perform('solo_audio_session', { deviceId: session.deviceId, sessionId: session.sessionId }),
    restore: () => perform('restore_audio_sessions'),
  };
}

export type SystemAudioController = ReturnType<typeof useSystemAudio>;
