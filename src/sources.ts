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
