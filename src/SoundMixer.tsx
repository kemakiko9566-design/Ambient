import { useEffect, useRef, useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { LoaderCircle, RotateCcw, Volume2, VolumeX } from './icons';
import { audioService } from './audio';
import { useAmbient } from './store';
import { isAudible } from './systemAudio';
import type { SystemAudioController, SystemAudioSession } from './systemAudio';

function SessionRow({ session, mixer }: { session: SystemAudioSession; mixer: SystemAudioController }) {
  const [volume, setVolume] = useState(session.volume);
  const [editing, setEditing] = useState(false);
  const committing = useRef(false);
  useEffect(() => { if (!editing) setVolume(session.volume); }, [session.volume, editing]);
  const commit = async () => {
    if (!editing || committing.current) return;
    committing.current = true;
    try {
      if (Math.abs(volume - session.volume) > .001) await mixer.setSession(session, { volume });
    } finally { committing.current = false; setEditing(false); }
  };
  const status = session.muted ? '已静音' : isAudible(session) ? '正在发声' : session.active ? '暂无声音' : '已暂停';
  return <article className="mixer-session">
    <div className="mixer-session-title"><div><strong>{session.name}</strong><span className={isAudible(session) ? 'audible' : ''}>{status}</span></div>
      <button className="icon-button" aria-label={`${session.muted ? '取消静音' : '静音'} ${session.name}`} disabled={mixer.busy} onClick={() => void mixer.setSession(session, { muted: !session.muted })}>{session.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
    </div>
    <small className="mixer-device">{session.deviceName}</small>
    <div className="mixer-meter" aria-label={`${session.name} 声音强度`}><i style={{ width: `${Math.min(100, Math.max(0, session.peak * 100))}%` }} /></div>
    <div className="mixer-volume"><input type="range" min="0" max="1" step=".01" value={volume} disabled={mixer.busy} aria-label={`${session.name} 音量`}
      onChange={(event) => { setEditing(true); setVolume(Number(event.target.value)); }} onPointerUp={() => void commit()} onBlur={() => void commit()}
      onKeyUp={(event) => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) void commit(); }} />
      <span>{Math.round(volume * 100)}%</span><button className="mixer-solo" disabled={mixer.busy} onClick={() => void mixer.solo(session)}>只听这个</button>
    </div>
  </article>;
}

export function SoundMixer({ mixer }: { mixer: SystemAudioController }) {
  const ambient = useAmbient();
  if (!isTauri()) return <div className="sound-mixer">
    <h2>网页声音</h2>
    <p className="mixer-note">在桌面版查看正在发声的应用，并控制它们的音量。</p>
    <article className="mixer-session"><strong>{ambient.source?.name ?? '选择一个电台或本地音乐开始播放'}</strong>
      <div className="mixer-volume"><button className="icon-button" aria-label={ambient.muted ? '取消静音' : '静音'} onClick={() => audioService.mute()}>{ambient.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
        <input aria-label="网页音量" type="range" min="0" max="1" step=".01" value={ambient.volume} onChange={(event) => audioService.volume(Number(event.target.value))} /><span>{Math.round(ambient.volume * 100)}%</span>
      </div>
    </article>
  </div>;
  const sessions = mixer.snapshot?.sessions.filter((session) => session.active || session.muted) ?? [];
  const count = sessions.filter(isAudible).length;
  return <div className="sound-mixer">
    <div className="mixer-heading"><div><h2>系统声音</h2><p>{!mixer.snapshot ? '正在读取应用声音' : count > 1 ? `${count} 个声音同时播放` : count === 1 ? '1 个声音正在播放' : '当前没有检测到发声'}</p></div>
      <button className={`icon-button ${mixer.busy ? 'spin' : ''}`} aria-label="刷新系统声音" disabled={mixer.busy} onClick={() => void mixer.refresh()}>{mixer.busy ? <LoaderCircle size={18} /> : <RotateCcw size={18} />}</button>
    </div>
    {mixer.snapshot?.canRestore && <button className="mixer-restore" disabled={mixer.busy} onClick={() => void mixer.restore()}><RotateCcw size={14} />恢复之前的声音</button>}
    {mixer.error && <p className="form-error" role="alert">{mixer.error}</p>}
    {mixer.snapshot?.warnings.map((warning) => <p className="mixer-note" key={warning}>{warning}</p>)}
    {!mixer.snapshot && !mixer.error && <p className="mixer-note" role="status">正在读取系统声音…</p>}
    {sessions.map((session) => <SessionRow key={`${session.deviceId}:${session.sessionId}`} session={session} mixer={mixer} />)}
    {mixer.snapshot && !sessions.length && <p className="mixer-note">应用开始播放后会出现在这里。</p>}
  </div>;
}
