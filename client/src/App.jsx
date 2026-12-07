import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Moon, Pause, PanelLeftClose, PanelLeftOpen, Play, RotateCcw, Sparkles, Sun, Trash2 } from 'lucide-react';
import BuildSentence, { allPlaced, tilesToAnswers } from './components/BuildSentence';
import ChatDock from './components/ChatDock';
import Listen from './components/Listen';
import Report from './components/Report';
import Stimulus from './components/Stimulus';
import { evaluateStreamed, forgetMe, generateQuestion, getCatalog } from './lib/api';
import { clock, limitText, safeGet, safeSet, sentenceCount, taskOf, trackOf, wordCount } from './lib/exam';
import { exportPdf } from './lib/pdf';

const MARK_STAGES = ['Reading the question and my answer', 'Scoring against the published descriptors', 'Diagnosing the causes of each error', 'Correcting the answer and writing a model', 'Planning your next practice'];
const MAX_IMAGE = 3 * 1024 * 1024;

const draftKey = (mode, track, part) => `${mode}:${track}:${part}`;

function readTheme() {
  const saved = safeGet('wj-theme', '');
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const [catalog, setCatalog] = useState(null);
  const [catalogError, setCatalogError] = useState('');
  const [mode, setMode] = useState(() => safeGet('wj-mode', 'IELTS'));
  const [tracks, setTracks] = useState(() => { try { return JSON.parse(safeGet('wj-tracks', '{}')); } catch (error) { return {}; } });
  const [parts, setParts] = useState({});
  const [targets, setTargets] = useState({});
  const [theme, setTheme] = useState(readTheme);
  // A phone starts with the setup panel folded, so the question generator is on the first screen. A saved choice wins.
  const [panelCollapsed, setPanelCollapsed] = useState(() => safeGet('wj-panel-collapsed', window.matchMedia?.('(max-width: 767px)').matches ? '1' : '0') === '1');
  const [drafts, setDrafts] = useState({});
  // Busy and error state belong to the task they started on, so switching tasks never shows another task's progress.
  const [busy, setBusy] = useState({});
  const [errors, setErrors] = useState({});
  const [stage, setStage] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [timer, setTimer] = useState({ left: 0, on: false, base: 0, endAt: 0 });
  const sheetRef = useRef(null);
  const sheetWrapRef = useRef(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    safeSet('wj-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = theme === 'dark' ? '#050505' : '#f3f4f0';
  }, [theme]);

  const loadCatalog = useCallback(async () => {
    setCatalogError('');
    try { setCatalog(await getCatalog()); } catch (err) { setCatalogError(err.message); }
  }, []);
  useEffect(() => { loadCatalog(); }, [loadCatalog]);

  const exam = catalog?.[mode] || (catalog ? catalog.IELTS : null);
  const activeMode = catalog?.[mode] ? mode : 'IELTS';
  const trackId = exam ? (exam.tracks[tracks[activeMode]] ? tracks[activeMode] : exam.defaultTrack) : '';
  const track = exam ? trackOf(catalog, activeMode, trackId) : null;
  const partId = track ? (track.tasks[parts[`${activeMode}:${trackId}`]] ? parts[`${activeMode}:${trackId}`] : Object.keys(track.tasks)[0]) : '';
  const task = track ? track.tasks[partId] : null;
  const target = exam ? (targets[activeMode] || exam.defaultTarget) : '';
  const key = draftKey(activeMode, trackId, partId);
  const draft = drafts[key] || {};
  const generating = busy[key] === 'generating';
  const marking = busy[key] === 'marking';
  const error = errors[key] || '';
  const setBusyFor = (taskKey, value) => setBusy((current) => ({ ...current, [taskKey]: value }));
  const setError = (value, taskKey = key) => setErrors((current) => ({ ...current, [taskKey]: value }));
  const patch = useCallback((changes) => setDrafts((current) => ({ ...current, [key]: { ...current[key], ...changes } })), [key]);

  // A saved draft comes back after a reload. Generated items and reports stay in memory only.
  useEffect(() => {
    if (!task) return;
    const saved = safeGet(`wj-draft:${key}`, '');
    if (saved && !drafts[key]?.answer) patch({ answer: saved });
  }, [key, task]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (task) safeSet(`wj-draft:${key}`, draft.answer || ''); }, [draft.answer, key, task]);

  useEffect(() => {
    // Ctrl or Cmd with backslash. Not a character anyone types into the draft.
    const onKey = (event) => {
      if (event.key !== '\\' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      event.preventDefault();
      togglePanel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Hiding the panel removes the focused control inside it, so move focus to the toggle.
  function togglePanel() {
    const focusInside = Boolean(document.getElementById('rail-body')?.contains(document.activeElement));
    const next = !panelCollapsed;
    safeSet('wj-panel-collapsed', next ? '1' : '0');
    setPanelCollapsed(next);
    if (focusInside) window.requestAnimationFrame(() => document.getElementById('panel-toggle')?.focus());
  }

  useEffect(() => { safeSet('wj-mode', activeMode); }, [activeMode]);
  useEffect(() => { safeSet('wj-tracks', JSON.stringify(tracks)); }, [tracks]);

  useEffect(() => {
    if (!task) return;
    setTimer({ left: task.timeMinutes * 60, on: false, base: task.timeMinutes * 60, endAt: 0 });
    setError('');
    document.title = `${activeMode} ${task.label} · Writer`;
  }, [key, task?.timeMinutes]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!timer.on) return undefined;
    const id = setInterval(() => setTimer((current) => {
      // Measured against the clock, so a throttled background tab cannot run slow.
      const left = Math.max(0, Math.ceil((current.endAt - Date.now()) / 1000));
      return left === 0 ? { ...current, left: 0, on: false } : { ...current, left };
    }), 500);
    return () => clearInterval(id);
  }, [timer.on]);

  useEffect(() => {
    if (!marking) return undefined;
    setStage(0);
    const id = setInterval(() => setStage((value) => Math.min(value + 1, MARK_STAGES.length - 1)), 9000);
    return () => clearInterval(id);
  }, [marking]);

  const isBuild = task?.input === 'tiles';
  const answer = draft.answer || '';
  const words = wordCount(answer);
  const sentences = sentenceCount(answer);
  const generated = draft.generated;
  const custom = draft.customOpen;
  const questionText = custom ? (draft.custom || '') : (generated?.question || '');
  const tileRows = draft.tiles;
  const buildItems = generated?.stimulus?.items;

  const gate = useMemo(() => {
    if (!task || isBuild || !words) return null;
    if (task.oneSentence && sentences > 1) return { ok: false, text: `${sentences} sentences. This task needs one.` };
    if (task.minWords && words < task.minWords) return { ok: false, text: `${task.minWords - words} words under the ${task.minWords} minimum` };
    if (task.maxWords && words > task.maxWords) return { ok: false, text: `${words - task.maxWords} words over the ${task.maxWords} limit` };
    if (task.minWords || task.maxWords) return { ok: true, text: 'Within the length range' };
    return null;
  }, [task, isBuild, words, sentences]);

  const canMark = isBuild ? Boolean(generated?.id) && allPlaced(tileRows) : words > 0 && questionText.trim().length > 0;

  async function onGenerate() {
    setBusyFor(key, 'generating');
    setError('');
    try {
      const item = await generateQuestion({ mode: activeMode, track: trackId, part: partId });
      patch({ generated: item, customOpen: false, tiles: undefined, report: undefined });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyFor(key, null);
    }
  }

  async function onImage(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_IMAGE) { setError('That image is over 3 MB. Use a smaller file.'); return; }
    patch({ image: await readFile(file), imageName: file.name });
  }

  async function onMark() {
    setBusyFor(key, 'marking');
    setError('');
    patch({ report: undefined });
    window.requestAnimationFrame(() => sheetWrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    try {
      const body = { mode: activeMode, track: trackId, part: partId, targetScore: target, questionId: custom ? undefined : generated?.id, question: questionText, notes: draft.notes || '' };
      if (isBuild) body.answers = tilesToAnswers(buildItems, tileRows);
      else { body.answer = answer; if (custom && draft.image) body.image = draft.image; }
      patch({ report: await evaluateStreamed(body, { onScore: (partial) => patch({ report: partial }) }) });
    } catch (err) {
      patch({ report: undefined });
      setError(err.status === 410 ? 'This practice set expired. Generate a new set.' : err.message);
    } finally {
      setBusyFor(key, null);
    }
  }

  async function onPdf() {
    if (!report || report.partial) return;
    setExporting(true);
    try {
      const minutes = Number(task.timeMinutes) || 0;
      await exportPdf(report, {
        name: `${activeMode}-${task.label}-mark-sheet`.replace(/\s+/g, '-'),
        answer,
        timeLimit: minutes ? `${minutes} minutes` : '',
        date: new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }),
      });
    } catch (err) {
      console.error('PDF export failed', err);
      setError(err?.message ? `${err.message} If it keeps failing, use your browser's Print command and choose Save as PDF.` : 'The PDF could not be built. Try again.');
    } finally { setExporting(false); }
  }

  async function onForget() {
    if (!window.confirm('Erase everything the desk remembers about you, including past marks and tutor notes? This cannot be undone.')) return;
    try {
      await forgetMe();
      try {
        Object.keys(localStorage).filter((name) => name.startsWith('wj-') && name !== 'wj-theme').forEach((name) => localStorage.removeItem(name));
      } catch { /* storage may be blocked */ }
      window.location.reload();
    } catch (err) { setError(err.message); }
  }

  if (!catalog) {
    return (
      <main className="main" style={{ minHeight: '100dvh', alignContent: 'center', justifyItems: 'start', maxWidth: '36rem', margin: '0 auto' }}>
        <h1 className="brand">Writing <b>Journey</b></h1>
        {catalogError ? (
          <>
            <p className="error" role="alert">{catalogError}</p>
            <button type="button" className="btn primary" onClick={loadCatalog}>Try again</button>
          </>
        ) : <p className="data faint typing">Opening the desk</p>}
      </main>
    );
  }

  const report = draft.report;
  const showSheet = marking || Boolean(report);
  const chatContext = { mode: activeMode, track: trackId, part: partId, taskName: task.label };

  return (
    <>
      <header className="topbar">
        <svg className="brand-mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
          <path className="mark-ink" fillRule="evenodd" d="M32 57C28 42 24 30 12 20L12 13C12 10 14 8 17 8L47 8C50 8 52 10 52 13L52 20C40 30 36 42 32 57Z M30.5 17H33.5V54H30.5Z" />
          <circle className="mark-accent" cx="32" cy="17" r="3.5" />
        </svg>
        <h1 className="brand">Writer</h1>
        <div className="tabs" role="tablist" aria-label="Exam">
          {Object.keys(catalog).map((m) => (
            <button key={m} id={`mode-${m}`} role="tab" type="button" aria-selected={m === activeMode} onClick={() => setMode(m)}>{m}</button>
          ))}
        </div>
        <div className="tools">
          <button type="button" id="theme-toggle" className="btn quiet icon-btn" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Use the light theme' : 'Use the dark theme'}>{theme === 'dark' ? <Sun /> : <Moon />}</button>
          <button type="button" className="btn quiet icon-btn" onClick={onForget} aria-label="Erase what the desk remembers about me" title="Erase my data"><Trash2 /></button>
        </div>
      </header>

      <div className={`desk${panelCollapsed ? ' panel-collapsed' : ''}`}>
        <aside className={`rail${panelCollapsed ? ' is-collapsed' : ''}`} aria-label="Task setup">
          <div className="rail-head">
            <button type="button" id="panel-toggle" className="btn quiet icon-btn panel-toggle" aria-expanded={!panelCollapsed} aria-controls="rail-body" aria-label={panelCollapsed ? 'Expand panel' : 'Collapse panel'} title={panelCollapsed ? 'Expand panel (Ctrl+\\)' : 'Collapse panel (Ctrl+\\)'} onClick={togglePanel}>
              {panelCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            </button>
            {panelCollapsed ? <span className="rail-mark data" aria-hidden="true">{activeMode}</span> : null}
          </div>
          <div id="rail-body" className="rail-body" hidden={panelCollapsed}>
          {Object.keys(exam.tracks).length > 1 ? (
            <section>
              <h2>{activeMode === 'IELTS' ? 'Module' : 'Version'}</h2>
              <div className="tabs" role="group" aria-label="Version">
                {Object.values(exam.tracks).map((t) => (
                  <button key={t.id} type="button" aria-pressed={t.id === trackId} onClick={() => setTracks((current) => ({ ...current, [activeMode]: t.id }))}>{t.label}</button>
                ))}
              </div>
            </section>
          ) : null}

          <section>
            <h2>Task</h2>
            <div className="tasklist">
              {Object.values(track.tasks).map((t) => (
                <button key={t.id} type="button" aria-current={t.id === partId} onClick={() => setParts((current) => ({ ...current, [`${activeMode}:${trackId}`]: t.id }))}>
                  <span className="ttl">{t.label}</span>
                  <span className="data">{t.timeMinutes} min</span>
                  <span className="name">{t.name}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="field">
            <h2 style={{ margin: 0 }}>{exam.targetLabel}</h2>
            <select id="target-select" className="select" value={target} onChange={(event) => setTargets((current) => ({ ...current, [activeMode]: event.target.value }))} aria-label={exam.targetLabel}>
              {exam.targetValues.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </section>

          <section>
            <h2>This task</h2>
            <dl className="limits">
              <div><dt>Length</dt><dd>{limitText(task)}</dd></div>
              <div><dt>Time</dt><dd className="num">{task.timeMinutes} min{task.timeInferred ? ' (estimated)' : ''}</dd></div>
              <div><dt>Scale</dt><dd className="num">{task.scoring === 'band' ? '0 to 9 bands' : `0 to ${task.itemMax} points`}</dd></div>
            </dl>
          </section>

          <section className="timer">
            <h2 style={{ margin: 0 }}>Timer</h2>
            <p className={`clock ${timer.left === 0 && timer.base ? 'up' : ''}`} id="timer-clock" role="timer" aria-live="off">{clock(timer.left)}</p>
            <div className="row">
              <button type="button" id="timer-toggle" className="btn small" onClick={() => setTimer((current) => { const on = !current.on && current.left > 0; return { ...current, on, endAt: on ? Date.now() + current.left * 1000 : 0 }; })} disabled={timer.left === 0}>{timer.on ? <><Pause />Pause</> : <><Play />Start</>}</button>
              <button type="button" className="btn quiet small" onClick={() => setTimer((current) => ({ ...current, left: current.base, on: false }))} aria-label="Reset timer"><RotateCcw /></button>
            </div>
            {timer.left === 0 && timer.base ? <p className="data" style={{ color: 'var(--bad)' }} role="status">Time is up</p> : null}
          </section>
          </div>
        </aside>

        <main className={`main ${showSheet ? 'split' : ''}`}>
          <div className="workspace">
            <section className="panel" aria-labelledby="prompt-title">
              <div className="panel-head">
                <h2 id="prompt-title">Question Generator</h2>
                {!isBuild ? (
                  <button type="button" className="btn quiet small" aria-pressed={Boolean(custom)} onClick={() => patch({ customOpen: !custom })}>{custom ? 'Use a generated question' : 'Prompt my own question'}</button>
                ) : null}
                <button type="button" id="generate-question-btn" className="btn primary small" onClick={onGenerate} disabled={generating || marking}><Sparkles />{generating ? 'Writing the item' : generated ? 'New question' : isBuild ? 'Generate a set' : 'Generate a question'}</button>
              </div>
              <div className="panel-body">
                {generating ? <div className="scan" role="status" aria-label="Generating" /> : null}
                {custom && !isBuild ? (
                  <>
                    <label className="field">
                      <span className="data">Paste the question</span>
                      <textarea id="question-input" className="textarea" value={draft.custom || ''} onChange={(event) => patch({ custom: event.target.value })} rows={6} maxLength={6000} />
                    </label>
                    {task.needsVisual ? (
                      <div className="statusbar" style={{ padding: 0 }}>
                        <label className="btn quiet small" style={{ cursor: 'pointer' }}><ImagePlus />{draft.imageName ? 'Replace image' : 'Add the chart image'}<input type="file" accept="image/*" onChange={onImage} className="sr-only" /></label>
                        {draft.imageName ? <span className="data faint">{draft.imageName}</span> : <span className="data faint">Optional. Reads the chart for scoring.</span>}
                        {draft.image ? <button type="button" className="btn quiet small" onClick={() => patch({ image: '', imageName: '' })}>Remove</button> : null}
                      </div>
                    ) : null}
                    {questionText ? <Listen text={questionText} label="Listen" /> : null}
                  </>
                ) : generated ? (
                  <Stimulus item={generated} />
                ) : (
                  <div className="hint">{isBuild ? 'Generate a practice set. Each item gives you tiles to arrange into one sentence.' : `Generate an ${activeMode} ${task.label} question, or prompt your own. The question matches the official format.`}</div>
                )}
              </div>
            </section>

            <section className="panel" aria-labelledby="draft-title">
              <div className="panel-head">
                <h2 id="draft-title">{isBuild ? 'Build the sentences' : 'My Answer'}</h2>
                {!isBuild && answer ? <button type="button" className="btn quiet small" onClick={() => patch({ answer: '' })}>Clear</button> : null}
              </div>
              {isBuild ? (
                <div className="panel-body">
                  {buildItems ? <BuildSentence items={buildItems} value={tileRows} onChange={(rows) => patch({ tiles: rows })} /> : <div className="hint">The tiles appear when you generate a set.</div>}
                </div>
              ) : (
                <div className="editor">
                  <textarea id="answer-input" className="textarea" value={answer} onChange={(event) => patch({ answer: event.target.value })} placeholder={task.oneSentence ? 'Write one sentence.' : 'Write your answer here.'} aria-label="My Answer" spellCheck lang="en" />
                  <div className="statusbar">
                    <span className="data num" id="word-count">{words} words</span>
                    {task.minWords ? <span className="meter" aria-hidden="true"><i style={{ width: `${Math.min(100, (words / task.minWords) * 100)}%` }} /></span> : null}
                    {gate ? <span className={`data gate ${gate.ok ? 'ok' : ''}`} role="status">{gate.text}</span> : null}
                  </div>
                  <details className="notes">
                    <summary className="data soft" style={{ cursor: 'pointer' }}>Planner note</summary>
                    <label className="field" style={{ marginTop: '0.75rem' }}>
                      <span className="sr-only">Planner note</span>
                      <textarea className="textarea" rows={3} maxLength={2000} value={draft.notes || ''} onChange={(event) => patch({ notes: event.target.value })} placeholder="Your outline or plan, if you made one." />
                    </label>
                  </details>
                </div>
              )}
              <div className="statusbar" style={{ borderTop: '1px solid var(--line)' }}>
                {error ? <p className="error" role="alert" style={{ flex: '1 1 100%' }}>{error}</p> : null}
                <span className="data faint">{isBuild ? 'Scored by code against the keyed sentences' : 'Scored by a specialist agent against official grading standards'}</span>
                <button type="button" id="evaluate-btn" className="btn primary spacer" onClick={onMark} disabled={!canMark || marking || generating}>{marking ? 'Marking' : isBuild ? 'Check my sentences' : 'Mark my answer'}</button>
              </div>
            </section>
          </div>

          {showSheet ? (
            <div className="sheet-wrap" ref={sheetWrapRef}>
              {marking && !report ? (
                <div className="progress" role="status" aria-live="polite">
                  <h2 style={{ fontWeight: 300, fontSize: '1.5rem', letterSpacing: '-0.02em' }}>{isBuild ? 'Checking your sentences' : 'Marking my answer'}</h2>
                  <div className="scan" />
                  {!isBuild ? (
                    <ol>{MARK_STAGES.map((text, index) => <li key={text} className={index === stage ? 'on' : ''}>{text}</li>)}</ol>
                  ) : <p className="soft">The sentences are checked by code. The tutor then explains each miss.</p>}
                  <p className="data faint">This takes up to two minutes. Keep this page open.</p>
                </div>
              ) : <Report report={report} ref={sheetRef} onPdf={onPdf} exporting={exporting} target={activeMode === 'IELTS' ? target : undefined} />}
            </div>
          ) : null}
        </main>
      </div>

      <ChatDock context={chatContext} report={report?.partial ? undefined : report} />
    </>
  );
}
