import { forwardRef } from 'react';
import { Download } from 'lucide-react';
import Listen from './Listen';
import Ruler from './Ruler';
import { renderCorrectedDraft, renderSafeMarkdown } from '../lib/format';
import { scoreLabel } from '../lib/exam';

const arr = (value) => (Array.isArray(value) ? value : []);

function Section({ id, title, children, aside }) {
  return (
    <section className="section" id={id}>
      <div className="panel-head" style={{ padding: 0, border: 0 }}>
        <h2>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function BuildSummary({ report }) {
  return (
    <Section id="items" title="Sentence by sentence">
      <div className="build-sum">
        {arr(report.buildResults).map((row) => (
          <div key={row.item} className="b-row">
            <span className={`data tag ${row.correct ? 'ok' : 'no'}`}>{`Item ${row.item} · ${row.correct ? 'correct' : 'not yet'}`}</span>
            <span className="soft">{row.context}</span>
            {!row.correct ? <span className="diff"><span className="was">{row.attemptSentence}</span><span className="now">{row.keySentence}</span></span> : <span>{row.keySentence}</span>}
            {row.why ? <span className="soft">{row.why}</span> : null}
          </div>
        ))}
      </div>
    </Section>
  );
}

const Report = forwardRef(function Report({ report, onPdf, exporting, target }, ref) {
  const scale = report.scoreScale || { max: 9 };
  const criteria = arr(report.traits).length ? report.traits.map((trait) => ({ ...trait, ...(report.criteria?.[trait.key] || {}) })) : Object.entries(report.criteria || {}).map(([key, value]) => ({ key, ...value }));
  const isBand = report.mode === 'IELTS';
  const nav = [
    ['marks', 'Marks'], ...(report.partial ? [] : [['overview', 'Overview']]),
    ...(arr(report.buildResults).length ? [['items', 'Sentences']] : []),
    ...(arr(report.diagnostics).length ? [['diagnosis', 'Diagnosis']] : []),
    ...(arr(report.sentenceInsights).length ? [['clinic', 'Sentence clinic']] : []),
    ...(report.correction ? [['corrected', 'Corrected']] : []),
    ...(report.modelAnswer ? [['model', 'Model']] : []),
    ...(arr(report.practicePlan).length ? [['plan', 'Practice']] : []),
  ];

  return (
    <article className="sheet" ref={ref} id="report-content">
      <header className="sheet-head">
        <div className="data faint sheet-meta"><span className="sheet-task">{`${report.mode}${report.taskLabel ? ` · ${report.taskLabel}` : ''}`}</span>{report.wordCount ? <span>{` · ${report.wordCount} words`}</span> : null}</div>
        <div className="score-row">
          <p className="score" id="score-label" aria-label={`Score ${scoreLabel(report)} out of ${scale.max}`}>{scoreLabel(report)}<small>/ {scale.max}</small></p>
          <div className="statusbar" style={{ padding: 0, marginLeft: 'auto' }}>
            <button type="button" className="btn quiet small" onClick={onPdf} disabled={exporting || report.partial}><Download />{exporting ? 'Preparing' : 'PDF'}</button>
          </div>
        </div>
        <Ruler score={report.score} max={scale.max} target={isBand ? target : undefined} label="Overall" />
        <p className="notice" id="score-notice">{report.scoreNotice}</p>
        {report.partial ? <p className="notice" id="partial-notice" role="status">Coaching is still being written. Your score and marks are final.</p> : null}
      </header>

      <nav className="sheet-nav data" aria-label="Sheet sections">
        {nav.map(([id, label]) => <a key={id} href={`#${id}`} onClick={(event) => { event.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>{label}</a>)}
      </nav>

      <Section id="marks" title="Marks by criterion">
        <div className="rule-list" id="criterion-bars">
          {criteria.map((item) => (
            <div key={item.key} className="rule">
              <div className="rule-top"><span>{item.label || item.key}</span><span className="val">{item.score}<span className="faint"> / {item.max}</span></span></div>
              <Ruler score={item.score} max={item.max} label={item.label || item.key} />
              {item.reason ? <p className="soft pretty">{item.reason}</p> : null}
              {arr(item.evidence).length ? <ul className="soft" style={{ display: 'grid', gap: '0.25rem' }}>{item.evidence.map((quote, index) => <li key={index}>&ldquo;{String(quote).replace(/^[\s"'\u201c\u2018]+|[\s"'\u201d\u2019]+$/g, '')}&rdquo;</li>)}</ul> : null}
              {item.nextStep ? <p><span className="data faint">Next </span>{item.nextStep}</p> : null}
            </div>
          ))}
        </div>
      </Section>

      {report.partial ? null : <Section id="overview" title="Overview" aside={<Listen text={report.overview} label="Listen" />}>
        <p className="prose" id="overview-output">{report.overview}</p>
        {arr(report.targetBandGap).length ? <ul className="chips" id="target-gap-output">{report.targetBandGap.map((gap, index) => <li key={index} className="chip">{gap}</li>)}</ul> : null}
        {arr(report.topPriorities).length ? <ol className="priority" id="priority-output">{report.topPriorities.map((item, index) => <li key={index}>{item}</li>)}</ol> : null}
        {report.encouragement ? <p className="soft">{report.encouragement}</p> : null}
      </Section>}

      {arr(report.buildResults).length ? <BuildSummary report={report} /> : null}

      {arr(report.diagnostics).length ? (
        <Section id="diagnosis" title="Diagnosis">
          <div id="diagnosis-output">
            {report.diagnostics.map((row, index) => (
              <div key={index} className="item">
                <h3>{row.issue} <span className="data faint">{row.criterion}</span></h3>
                <p className="soft"><span className="data">Cause </span>{row.rootCause}</p>
                <p className="soft"><span className="data">Cost </span>{row.whyItMatters}</p>
                <p><span className="data faint">Fix </span>{row.fixStrategy}</p>
              </div>
            ))}
          </div>
          <div className="cols two">
            {arr(report.ideaInsights).length ? (
              <div id="idea-output">
                <h3>Ideas</h3>
                {report.ideaInsights.map((row, index) => (
                  <div key={index} className="item"><span className="diff"><span className="was">{row.originalIdea}</span><span className="now">{row.deeperAlternative}</span></span><p className="soft">{row.problem}</p></div>
                ))}
              </div>
            ) : null}
            {arr(report.cohesionMap).length ? (
              <div id="cohesion-output">
                <h3>Flow</h3>
                {report.cohesionMap.map((row, index) => (
                  <div key={index} className="item"><p><span className="data faint">{String(row.step).padStart(2, '0')} </span>{row.role}</p><p className="soft">{row.linkQuality}. {row.improvement}</p></div>
                ))}
              </div>
            ) : null}
          </div>
        </Section>
      ) : null}

      {arr(report.sentenceInsights).length ? (
        <Section id="clinic" title="Sentence clinic">
          <div id="sentence-output">
            {report.sentenceInsights.map((row, index) => (
              <div key={index} className="item">
                <span className="data faint">{`Sentence ${row.sentenceNumber} · ${row.issueType}`}</span>
                <span className="diff"><span className="was">{row.original}</span><span className="now">{row.revised}</span></span>
                <p className="soft">{row.whyWrong} {row.principle}</p>
              </div>
            ))}
          </div>
          <div className="cols two">
            {arr(report.vocabularyUpgrades).length ? (
              <div id="vocab-output"><h3>Vocabulary</h3>
                {report.vocabularyUpgrades.map((row, index) => <div key={index} className="item"><span className="diff"><span className="was">{row.original}</span><span className="now">{row.upgrade}</span></span><p className="soft">{row.reason}</p></div>)}
              </div>
            ) : null}
            {arr(report.grammarPatterns).length ? (
              <div id="grammar-output"><h3>Grammar patterns</h3>
                {report.grammarPatterns.map((row, index) => <div key={index} className="item"><p>{row.pattern}</p><p className="soft">{row.problem}</p><p className="now" style={{ color: 'var(--good)' }}>{row.exampleFix}</p></div>)}
              </div>
            ) : null}
          </div>
        </Section>
      ) : null}

      {report.correction ? (
        <Section id="corrected" title="Corrected answer">
          <div className="draft" id="correction-output" dangerouslySetInnerHTML={{ __html: renderCorrectedDraft(report.correction) }} />
          {arr(report.correctionNotes).length ? <ul className="soft" id="correction-notes-output">{report.correctionNotes.map((note, index) => <li key={index}>{note}</li>)}</ul> : null}
        </Section>
      ) : null}

      {report.modelAnswer ? (
        <Section id="model" title="Model answer" aside={<Listen text={report.modelAnswer} label="Listen" />}>
          <div className="draft" id="model-answer-output" dangerouslySetInnerHTML={{ __html: renderSafeMarkdown(report.modelAnswer) }} />
          {arr(report.modelAnswerNotes).length ? <ul className="soft" id="model-notes-output">{report.modelAnswerNotes.map((note, index) => <li key={index}>{note}</li>)}</ul> : null}
        </Section>
      ) : null}

      {arr(report.practicePlan).length ? (
        <Section id="plan" title="Practice plan">
          <div id="practice-output">
            {report.practicePlan.map((row, index) => (
              <div key={index} className="item">
                <h3><span className="data faint">{String(row.priority || index + 1).padStart(2, '0')} </span>{row.focus}</h3>
                <p>{row.drill}</p>
                <p className="soft"><span className="data">Done when </span>{row.successSignal}</p>
              </div>
            ))}
          </div>
        </Section>
      ) : null}
    </article>
  );
});

export default Report;
