import { useState } from 'react';
import Listen from './Listen';

// A validated photo served by the server. It shows a skeleton while loading and falls back to the
// text description on error. The alt text comes from the server's validator, which saw the picture.
function PictureBlock({ image }) {
  const [state, setState] = useState('loading');
  const ratio = image.width && image.height ? `${image.width} / ${image.height}` : '4 / 3';
  const credit = [image.creator ? `Photo by ${image.creator}` : 'Photo', image.licence, `via ${image.provider}`].join(', ');
  return (
    <figure className="picture" style={{ margin: 0, display: 'grid', gap: '0.4rem', justifyItems: 'center', width: '100%' }}>
      {state === 'error' ? (
        <p role="status" className="data" style={{ margin: 0, fontSize: '0.85rem' }}>The picture could not load. The description above shows the scene.</p>
      ) : (
        <div style={{ position: 'relative', width: '100%', maxWidth: 560, maxHeight: 'min(60vh, 440px)', aspectRatio: ratio, borderRadius: 8, overflow: 'hidden', background: 'var(--surface-2, #eceef2)' }}>
          {state === 'loading' ? (
            <div aria-hidden="true" className="picture-skeleton" style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, transparent, rgba(127,127,127,0.18), transparent) 0 0 / 200% 100%' }} />
          ) : null}
          <img
            src={`/image/${image.id}`}
            alt={image.alt}
            width={image.width}
            height={image.height}
            loading="lazy"
            decoding="async"
            onLoad={() => setState('ready')}
            onError={() => setState('error')}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', opacity: state === 'ready' ? 1 : 0, transition: 'opacity 200ms ease' }}
          />
        </div>
      )}
      {state !== 'error' ? (
        <figcaption className="data" style={{ fontSize: '0.8rem', textAlign: 'center', maxWidth: 560 }}>
          {credit}.{' '}
          {image.sourceUrl ? <a href={image.sourceUrl} target="_blank" rel="noopener noreferrer">View source</a> : null}
        </figcaption>
      ) : null}
    </figure>
  );
}

// Renders a generated item. The server composes the full wording, so the text shows as written.
export default function Stimulus({ item }) {
  const visual = item.stimulus?.visual;
  const keywords = item.stimulus?.keywords;
  const image = item.stimulus?.image;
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
      {image?.id ? <PictureBlock image={image} /> : null}
      {item.verified?.image && !item.verified.image.found ? (
        <p className="data" style={{ margin: 0, fontSize: '0.8rem' }}>No suitable picture was found for this item. The description above shows the scene.</p>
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
