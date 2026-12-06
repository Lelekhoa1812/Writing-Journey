import { useEffect, useRef, useState } from 'react';
import { Loader, Square, Volume2 } from 'lucide-react';
import { speak } from '../lib/api';

const cache = new Map();
let current = null;
let ticket = 0;
const CACHE_MAX = 12;

function stopCurrent() {
  if (current) { current.audio.pause(); current.done(); current = null; }
}

// Reads text aloud through the server's speech route. One voice plays at a time.
export default function Listen({ text, label = 'Listen', small = true }) {
  const [state, setState] = useState('idle');
  const [note, setNote] = useState('');
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; if (current?.owner === alive) stopCurrent(); }; }, []);

  async function toggle() {
    if (state === 'playing') { stopCurrent(); return; }
    if (state === 'loading' || !text?.trim()) return;
    stopCurrent();
    const mine = ++ticket;
    setNote('');
    setState('loading');
    try {
      const key = text.slice(0, 1500);
      let url = cache.get(key);
      if (!url) {
        url = URL.createObjectURL(await speak(key));
        cache.set(key, url);
        if (cache.size > CACHE_MAX) {
          const oldest = cache.keys().next().value;
          URL.revokeObjectURL(cache.get(oldest));
          cache.delete(oldest);
        }
      }
      // Another Listen started while this one loaded. Only the newest may play.
      if (mine !== ticket) { if (alive.current) setState('idle'); return; }
      if (!alive.current) return;
      const audio = new Audio(url);
      const done = () => alive.current && setState('idle');
      audio.onended = done;
      audio.onerror = done;
      current = { audio, done, owner: alive };
      setState('playing');
      await audio.play();
    } catch (error) {
      if (!alive.current) return;
      setState('idle');
      setNote(error.status === 503 ? 'Read aloud is not set up here.' : error.status === 429 ? 'Too many reads. Wait a moment.' : 'Read aloud is unavailable. Try again.');
    }
  }

  return (
    <span className="listen">
      <button type="button" className={`btn quiet ${small ? 'small' : ''}`} onClick={toggle} disabled={!text?.trim()} aria-pressed={state === 'playing'} aria-label={state === 'playing' ? 'Stop reading' : `${label} (read aloud)`}>
        {state === 'loading' ? <Loader className="spin" /> : state === 'playing' ? <Square /> : <Volume2 />}
        {state === 'playing' ? 'Stop' : label}
      </button>
      {note ? <span className="data faint" role="status" style={{ marginLeft: '0.5rem' }}>{note}</span> : null}
    </span>
  );
}
