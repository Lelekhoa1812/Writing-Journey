import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MessageSquare, RotateCcw, Send, X } from 'lucide-react';
import Listen from './Listen';
import { chat, resetChat } from '../lib/api';
import { escapeMessage } from '../lib/format';
import { safeGet, safeSet } from '../lib/exam';

const BUTTON = 48;
const MARGIN = 12;
const STORE = 'wj-chat';
const POS = 'wj-dock-pos';
const MAX_SAVED = 24;

const newSession = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : Math.random().toString(36).slice(2) + Date.now().toString(36));

function load() {
  try {
    const saved = JSON.parse(safeGet(STORE, 'null'));
    if (saved?.sessionId) return saved;
  } catch (error) { /* start fresh */ }
  return { sessionId: newSession(), messages: [] };
}

function clamp(x, y) {
  const maxX = Math.max(MARGIN, window.innerWidth - BUTTON - MARGIN);
  const maxY = Math.max(MARGIN, window.innerHeight - BUTTON - MARGIN);
  return { x: Math.min(Math.max(MARGIN, x), maxX), y: Math.min(Math.max(MARGIN, y), maxY) };
}

// null means the learner never moved it: it stays anchored to the bottom-right corner.
function startPosition() {
  try {
    const saved = JSON.parse(safeGet(POS, 'null'));
    if (saved && Number.isFinite(saved.x)) return clamp(saved.x, saved.y);
  } catch (error) { /* default below */ }
  return null;
}

export default function ChatDock({ context, report }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(startPosition);
  const [dragging, setDragging] = useState(false);
  const [state, setState] = useState(load);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const drag = useRef(null);
  const log = useRef(null);
  const field = useRef(null);
  const btn = useRef(null);

  useEffect(() => {
    const onResize = () => setPos((current) => (current ? clamp(current.x, current.y) : current));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    safeSet(STORE, JSON.stringify({ sessionId: state.sessionId, messages: state.messages.slice(-MAX_SAVED) }));
  }, [state]);

  useLayoutEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [state.messages, busy, open]);
  useEffect(() => { if (open) field.current?.focus(); }, [open]);
  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape' && open) { setOpen(false); btn.current?.focus(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const savePos = useCallback((next) => safeSet(POS, JSON.stringify(next)), []);

  function onPointerDown(event) {
    const rect = btn.current.getBoundingClientRect();
    drag.current = { startX: event.clientX, startY: event.clientY, x: rect.left, y: rect.top, moved: false };
    btn.current.setPointerCapture(event.pointerId);
  }
  function onPointerMove(event) {
    const d = drag.current;
    if (!d) return;
    const dx = event.clientX - d.startX;
    const dy = event.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    d.moved = true;
    setDragging(true);
    setPos(clamp(d.x + dx, d.y + dy));
  }
  function onPointerUp(event) {
    const d = drag.current;
    drag.current = null;
    setDragging(false);
    if (btn.current?.hasPointerCapture(event.pointerId)) btn.current.releasePointerCapture(event.pointerId);
    if (!d) return;
    if (d.moved) setPos((current) => { if (current) savePos(current); return current; });
    else setOpen((value) => !value);
  }
  function onKeyDown(event) {
    const step = event.shiftKey ? 64 : 16;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[event.key]) {
      event.preventDefault();
      const rect = btn.current.getBoundingClientRect();
      const base = pos || { x: rect.left, y: rect.top };
      const next = clamp(base.x + moves[event.key][0], base.y + moves[event.key][1]);
      savePos(next);
      setPos(next);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setOpen((value) => !value);
    }
  }

  // Place the panel beside the button, inside the viewport.
  const [anchor, setAnchor] = useState({ x: 0, y: 0 });
  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const rect = btn.current.getBoundingClientRect();
    setAnchor({ x: rect.left, y: rect.top });
  }, [open, pos]);
  const panelWidth = Math.min(368, window.innerWidth - 24);
  const panelHeight = Math.min(496, window.innerHeight - 96);
  const left = Math.min(Math.max(MARGIN, anchor.x + BUTTON - panelWidth), window.innerWidth - panelWidth - MARGIN);
  const above = anchor.y - panelHeight - 8 >= MARGIN;
  const top = above ? anchor.y - panelHeight - 8 : Math.min(anchor.y + BUTTON + 8, window.innerHeight - panelHeight - MARGIN);

  async function send(text) {
    const message = (text ?? input).trim();
    if (!message || busy) return;
    setInput('');
    field.current?.focus();
    setBusy(true);
    setState((current) => ({ ...current, messages: [...current.messages, { role: 'user', content: message }] }));
    try {
      const data = await chat({
        message,
        sessionId: state.sessionId,
        mode: context.mode,
        track: context.track,
        part: context.part,
        evaluationContext: report || undefined,
      });
      setState((current) => ({
        sessionId: data.sessionId || current.sessionId,
        messages: [...current.messages, { role: 'assistant', content: data.reply, tools: data.tools, degraded: data.degraded }],
      }));
    } catch (error) {
      setState((current) => ({ ...current, messages: [...current.messages, { role: 'assistant', content: error.message, degraded: true }] }));
    } finally {
      setBusy(false);
      field.current?.focus();
    }
  }

  async function restart() {
    try { await resetChat(state.sessionId); } catch (error) { /* a new id is enough */ }
    setState({ sessionId: newSession(), messages: [] });
  }

  const suggestions = report
    ? ['Explain my score', 'What should I fix first?', 'Rewrite my weakest sentence']
    : ['How long should this be?', 'How is it marked?', 'Give me a planning tip'];

  return (
    <>
      <button ref={btn} type="button" className={`dock-btn ${dragging ? 'dragging' : ''}`} style={pos ? { left: pos.x, top: pos.y } : { right: 20, bottom: 20 }}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onKeyDown={onKeyDown}
        aria-label="Writing tutor chat. Drag or use arrow keys to move." aria-expanded={open}>
        {open ? <X /> : <MessageSquare />}
      </button>
      {open ? (
        <section className="dock" style={{ left, top, width: panelWidth, height: panelHeight }} role="dialog" aria-label="Writing tutor">
          <header className="dock-head">
            <strong>Tutor</strong>
            <span className="data faint">{context.mode} · {context.taskName}</span>
            <button type="button" className="btn quiet small icon-btn" onClick={restart} disabled={busy} aria-label="Start a new conversation" title="New conversation"><RotateCcw /></button>
            <button type="button" className="btn quiet small icon-btn" onClick={() => { setOpen(false); btn.current?.focus(); }} aria-label="Close chat"><X /></button>
          </header>
          <div className="dock-log" ref={log} aria-live="polite">
            {!state.messages.length ? (
              <div style={{ display: 'grid', gap: '0.75rem' }}>
                <p className="soft">Ask about limits, marking, your result, or how to improve a sentence. I read the published rules before I answer.</p>
                <div className="suggest">{suggestions.map((text) => <button key={text} type="button" className="btn quiet small" onClick={() => send(text)}>{text}</button>)}</div>
              </div>
            ) : null}
            {state.messages.map((message, index) => (
              <div key={index} className={`msg ${message.role}`}>
                <div className="bubble" dangerouslySetInnerHTML={{ __html: escapeMessage(message.content) }} />
                {message.role === 'assistant' ? (
                  <div className="meta data">
                    {message.tools?.length ? <span>{`Checked ${[...new Set(message.tools.map((step) => step.tool.replace(/_/g, ' ')))].join(', ')}`}</span> : null}
                    {!message.degraded ? <Listen text={message.content} label="Listen" /> : null}
                  </div>
                ) : null}
              </div>
            ))}
            {busy ? <p className="typing data">Thinking</p> : null}
          </div>
          <form className="dock-form" onSubmit={(event) => { event.preventDefault(); send(); }}>
            <input ref={field} value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask the tutor" maxLength={2000} aria-label="Message the tutor" />
            <button type="submit" className="btn" disabled={busy || !input.trim()} aria-label="Send message"><Send /></button>
          </form>
        </section>
      ) : null}
    </>
  );
}
