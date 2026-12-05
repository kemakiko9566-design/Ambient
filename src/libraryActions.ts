import { audioService } from './audio';
import { useAmbient } from './store';
import { useLibrary } from './library';
import { removeLocalFile } from './localFiles';

export function editSource(id: string, changes: { name: string; url?: string }) {
  const previous = useLibrary.getState().sources.find((source) => source.id === id);
  const updated = useLibrary.getState().update(id, changes);
  if (useAmbient.getState().source?.id === id) {
    if (previous?.kind === 'radio' && updated.kind === 'radio' && previous.url !== updated.url) audioService.stop(updated);
    else useAmbient.getState().set({ source: updated });
  }
  return updated;
}
export async function deleteSource(id: string) {
  const source = useLibrary.getState().sources.find((item) => item.id === id);
  if (!source) return;
  if (useAmbient.getState().source?.id === id) audioService.stop();
  await removeLocalFile(source);
  useLibrary.getState().remove(id);
}
