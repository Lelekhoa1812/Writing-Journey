import Listen from './Listen';

// Renders a generated item. The server composes the full wording, so the text shows as written.
export default function Stimulus({ item }) {
  const visual = item.stimulus?.visual;
  const keywords = item.stimulus?.keywords;
  const isBuild = item.stimulus?.kind === 'build';
  // The tile builder below carries the items, so the instruction line is enough here.
  const paragraphs = String(item.question || '').split(/\n{2,}/).filter(Boolean).slice(0, isBuild ? 1 : undefined);
  const fallback = item.verified?.fallback;
  return (
    <div className="enter" style={{ display: 'grid', gap: '1rem' }}>
      <div className="question">
        {paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
      </div>
      {keywords?.length ? (
        <div className="chips" aria-label="Words to use">
          {keywords.map((word) => <span key={word} className="chip data">{word}</span>)}
        </div>
      ) : null}
      {visual?.svg ? (
        <figure className="visual" style={{ margin: 0 }}>
          <div role="img" aria-label={`Chart. ${visual.facts?.join(' ') || ''}`.slice(0, 600)} dangerouslySetInnerHTML={{ __html: visual.svg }} />
        </figure>
      ) : null}
      <div className="statusbar" style={{ padding: 0 }}>
        <Listen text={paragraphs.join(' ')} label="Listen" />
        <span className={`data verified ${fallback ? 'fallback' : ''}`}>
          {fallback ? 'Stock item, model question was rejected' : item.verified?.unchecked ? 'Not independently checked' : 'Checked against the format rules'}
        </span>
      </div>
    </div>
  );
}
