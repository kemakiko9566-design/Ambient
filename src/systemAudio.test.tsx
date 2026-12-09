import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSystemAudio } from './systemAudio';
import type { SystemAudioController, SystemAudioSnapshot } from './systemAudio';

const mockInvoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => true, invoke: mockInvoke }));
let root: ReturnType<typeof createRoot>, container: HTMLDivElement, controller: SystemAudioController;
function Harness() { controller = useSystemAudio(); return null; }
const session = { deviceId: 'speaker', deviceName: 'Speakers', sessionId: 'music', processId: 7, name: 'Music', active: true, peak: .5, volume: .7, muted: false };
const snapshot = (muted: boolean): SystemAudioSnapshot => ({ sessions: [{ ...session, muted }], warnings: [], canRestore: false });
beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('system sound refreshes', () => {
  it('does not let an older poll overwrite a completed mute change', async () => {
    let finishOld!: (value: SystemAudioSnapshot) => void;
    let reads = 0;
    mockInvoke.mockImplementation((command) => {
      if (command !== 'list_audio_sessions') return Promise.resolve();
      if (++reads === 1) return new Promise((resolve) => { finishOld = resolve; });
      return Promise.resolve(snapshot(true));
    });
    act(() => root.render(<Harness />));
    await act(async () => { await controller.setSession(session, { muted: true }); });
    expect(controller.snapshot?.sessions[0].muted).toBe(true);
    await act(async () => { finishOld(snapshot(false)); });
    expect(controller.snapshot?.sessions[0].muted).toBe(true);
  });
  it('stops scheduling reads after the panel lifecycle ends', async () => {
    mockInvoke.mockResolvedValue(snapshot(false));
    await act(async () => root.render(<Harness />));
    expect(mockInvoke).toHaveBeenCalledOnce();
    act(() => root.render(null));
    await act(async () => vi.advanceTimersByTimeAsync(3000));
    expect(mockInvoke).toHaveBeenCalledOnce();
  });
});
