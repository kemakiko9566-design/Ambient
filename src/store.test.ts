import { beforeEach, describe, expect, it } from 'vitest';
import { useAmbient } from './store';

beforeEach(() => {
  localStorage.clear();
  useAmbient.getState().set({ volume: .65, muted: false, visualMode: 'spectrum', alwaysOnTop: true, reducedMotion: false });
});

describe('default spectrum preferences', () => {
  it('moves existing preferences to spectrum without losing volume or window settings', async () => {
    localStorage.setItem('ambient-preferences-v1', JSON.stringify({ version: 0, state: {
      volume: .3, muted: true, visualMode: 'waveform', alwaysOnTop: false, reducedMotion: true,
    } }));
    await useAmbient.persist.rehydrate();
    expect(useAmbient.getState()).toMatchObject({
      visualMode: 'spectrum', volume: .3, muted: true, alwaysOnTop: false, reducedMotion: true,
    });
  });

  it('restores a visualization explicitly chosen after the upgrade', async () => {
    useAmbient.getState().set({ visualMode: 'waveform' });
    const snapshot = localStorage.getItem('ambient-preferences-v1')!;
    useAmbient.getState().set({ visualMode: 'spectrum' });
    localStorage.setItem('ambient-preferences-v1', snapshot);
    await useAmbient.persist.rehydrate();
    expect(useAmbient.getState().visualMode).toBe('waveform');
  });
});
