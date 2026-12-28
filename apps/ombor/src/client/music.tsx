import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { useApp } from './ui';

type MusicInfo = { name: string; has_file: boolean; url: string; file_url: string };

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** Background music: low volume, a button to play or stop it. Browsers start sound only after a click. */
export function MusicPlayer() {
  const { user } = useApp();
  const [info, setInfo] = useState<MusicInfo | null>(null);
  const [playing, setPlaying] = useState(false);
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const audio = useRef<HTMLAudioElement | null>(null);
  const canSet = user.role === 'boss' || user.role === 'admin';

  const load = () => api<MusicInfo>('GET', '/music').then(setInfo).catch(() => setInfo(null));
  useEffect(() => { void load(); }, []);

  const src = info ? (info.has_file ? info.file_url : info.url) : '';
  useEffect(() => {
    const el = audio.current;
    if (!el) return;
    el.volume = 0.15;
    el.loop = true;
    if (!src) { el.pause(); setPlaying(false); }
  }, [src]);

  const toggle = async () => {
    const el = audio.current;
    if (!el || !src) return;
    if (playing) { el.pause(); setPlaying(false); return; }
    try { await el.play(); setPlaying(true); } catch { setError('Браузер мусиқани рухсат этмади, қайта босинг.'); }
  };

  const saveFile = async (file: File) => {
    setError('');
    try {
      const raw = await readAsDataUrl(file);
      // Some systems give no or an unusual type for mp3/m4a; set the type from the file name.
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      const byExt: Record<string, string> = { mp3: 'audio/mpeg', ogg: 'audio/ogg', m4a: 'audio/mp4', wav: 'audio/wav', flac: 'audio/flac', aac: 'audio/aac', webm: 'audio/webm' };
      const type = file.type.startsWith('audio/') ? file.type : (byExt[ext] ?? 'audio/mpeg');
      const data = raw.replace(/^data:[^;]*;/, `data:${type};`);
      await api('PUT', '/music', { data, name: file.name });
      await load();
    } catch (e: any) { setError(e?.message ?? 'Хато'); }
  };
  const saveLink = async () => {
    setError('');
    try { await api('PUT', '/music', { url: link }); setLink(''); await load(); } catch (e: any) { setError(e?.message ?? 'Хато'); }
  };
  const clear = async () => { await api('DELETE', '/music'); setPlaying(false); await load(); };

  if (!info && !canSet) return null;
  return (
    <div className="nav-music">
      {src && <audio ref={audio} src={src} preload="auto" />}
      {open && canSet && (
        <div className="card form" style={{ position: 'fixed', left: 84, bottom: 12, width: 340, zIndex: 60, textAlign: 'left' }}>
          <b>Мусиқа созламалари</b>
          <label className="btn" style={{ cursor: 'pointer', display: 'block', margin: '8px 0' }}>
            Аудио файл юклаш (mp3/ogg, 2 МБ гача)
            <input type="file" accept="audio/*" hidden onChange={(e) => {
              const f = e.target.files?.[0]; e.target.value = ''; if (f) void saveFile(f);
            }} />
          </label>
          <input placeholder="Ёки аудио файл линки (https://...)" value={link} onChange={(e) => setLink(e.target.value)} />
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            <button className="btn" onClick={() => void saveLink()} disabled={!link}>Линкни сақлаш</button>
            <button className="btn" onClick={() => void clear()} disabled={!src}>Ўчириш</button>
          </div>
          {error && <small style={{ color: 'crimson' }}>{error}</small>}
        </div>
      )}
      {src && (
        <button className="nav-music-btn" onClick={() => void toggle()} title={playing ? 'Ўчириш' : 'Мусиқа'}>
          <span className="nav-icon"><span style={{ fontSize: 20, lineHeight: '22px' }}>{playing ? '🔇' : '🔈'}</span></span>
          <span className="full">{playing ? 'Мусиқани ўчириш' : 'Мусиқа'}</span>
          <span className="short">{playing ? 'Ўчир' : 'Мусиқа'}</span>
        </button>
      )}
      {canSet && (
        <button className="nav-music-btn" onClick={() => setOpen(!open)} title="Мусиқа созламалари">
          <span className="nav-icon"><span style={{ fontSize: 20, lineHeight: '22px' }}>⚙</span></span>
          <span className="full">Мусиқа созламаси</span>
          <span className="short">Созлама</span>
        </button>
      )}
    </div>
  );
}
