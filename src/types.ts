export type IslandMode = 'collapsed' | 'expanded' | 'mini';
export type PlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';
export type VisualMode = 'waveform' | 'spectrum';
interface SourceBase {
  id: string;
  name: string;
  description: string;
  isFavorite: boolean;
  createdAt: number;
  updatedAt: number;
}
export interface RadioSource extends SourceBase { kind: 'radio'; url: string; }
export interface LocalSource extends SourceBase {
  kind: 'local';
  storage: 'browser' | 'native';
  fileName: string;
  filePath?: string;
  fileRef?: string;
  size?: number;
  lastModified?: number;
}
export type Source = RadioSource | LocalSource;
export type PlaybackError = 'invalid-url' | 'connection' | 'invalid-audio' | 'file-unavailable' | 'permission' | null;
