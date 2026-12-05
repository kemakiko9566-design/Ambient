import type { RadioSource } from './types';
const seedTime = 1796342400000;
export const stations: RadioSource[] = [
  { id: 'groove', name: 'Groove Salad', kind: 'radio', url: 'https://ice2.somafm.com/groovesalad-128-mp3', description: 'SomaFM · 氛围 / Downtempo' },
  { id: 'defcon', name: 'DEF CON Radio', kind: 'radio', url: 'https://ice2.somafm.com/defcon-128-mp3', description: 'SomaFM · 电子 / IDM' },
  { id: 'space', name: 'Space Station Soma', kind: 'radio', url: 'https://ice2.somafm.com/spacestation-128-mp3', description: 'SomaFM · 太空 / Ambient' },
  { id: 'drone', name: 'Drone Zone', kind: 'radio', url: 'https://ice2.somafm.com/dronezone-128-mp3', description: 'SomaFM · 极简 / Drone' },
].map((source) => ({ ...source, kind: 'radio' as const, isFavorite: false, createdAt: seedTime, updatedAt: seedTime }));
export function validateRadioUrl(input: string): string {
  let url: URL;
  try { url = new URL(input.trim()); }
  catch { throw new Error('URL 格式错误，请填写有效的 HTTP / HTTPS 音频流地址。'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('请输入不含账号密码的 HTTP / HTTPS 音频流地址。');
  return url.href;
}
export function localMime(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase();
  const types: Record<string, string> = { mp3: 'audio/mpeg', wav: 'audio/wav', flac: 'audio/flac', aac: 'audio/aac', m4a: 'audio/mp4', ogg: 'audio/ogg' };
  if (!ext || !types[ext]) throw new Error('支持 MP3、WAV、FLAC、AAC、M4A 和 OGG，实际兼容性取决于系统解码器。');
  return types[ext];
}
