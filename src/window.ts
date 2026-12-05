import { isTauri } from '@tauri-apps/api/core';
import { LogicalSize, PhysicalPosition } from '@tauri-apps/api/dpi';
import { getCurrentWindow, currentMonitor, primaryMonitor } from '@tauri-apps/api/window';
import { useAmbient } from './store';
import type { IslandMode } from './types';

const sizes: Record<IslandMode, [number, number]> = { collapsed: [264, 78], mini: [204, 72], expanded: [444, 564] };
let serial = Promise.resolve();
export async function initializeWindow() {
  if (!isTauri()) return;
  const win = getCurrentWindow();
  try {
    await win.setAlwaysOnTop(useAmbient.getState().alwaysOnTop);
    const monitor = await primaryMonitor();
    if (monitor) {
      const size = await win.outerSize();
      await win.setPosition(new PhysicalPosition(monitor.workArea.position.x + Math.round((monitor.workArea.size.width - size.width) / 2), monitor.workArea.position.y + Math.round(16 * monitor.scaleFactor)));
    }
  } finally { await win.show(); }
}
export function changeMode(mode: IslandMode) {
  serial = serial.catch(() => {}).then(async () => {
    if (isTauri()) {
      const win = getCurrentWindow();
      const previousSize = await win.outerSize();
      const position = await win.outerPosition();
      const monitor = await currentMonitor();
      await win.setSize(new LogicalSize(...sizes[mode]));
      const size = await win.outerSize();
      let x = position.x + Math.round((previousSize.width - size.width) / 2), y = position.y;
      if (monitor) {
        const area = monitor.workArea;
        x = Math.max(area.position.x, Math.min(x, area.position.x + area.size.width - size.width));
        y = Math.max(area.position.y, Math.min(y, area.position.y + area.size.height - size.height));
      }
      await win.setPosition(new PhysicalPosition(x, y));
    }
    useAmbient.getState().set({ mode });
  }).catch(() => { useAmbient.getState().set({ error: '窗口尺寸调整失败，请重试。' }); });
  return serial;
}
export async function dragWindow() { if (isTauri()) await getCurrentWindow().startDragging(); }
export async function setAlwaysOnTop(value: boolean) {
  try { if (isTauri()) await getCurrentWindow().setAlwaysOnTop(value); useAmbient.getState().set({ alwaysOnTop: value }); }
  catch { useAmbient.getState().set({ error: '置顶设置失败，请重试。' }); }
}
