// The desk's measuring rule: a hairline axis with a tick per mark, the score as a filled run, and an optional target pin.
export default function Ruler({ score, max, target, label }) {
  const total = Math.max(1, Number(max) || 1);
  const pct = (value) => `${Math.max(0, Math.min(100, (Number(value) / total) * 100))}%`;
  const ticks = Array.from({ length: Math.floor(total) + 1 }, (_, index) => index);
  return (
    <div className="ruler-wrap" role="img" aria-label={`${label}: ${score} out of ${max}${target ? `, target ${target}` : ''}`}>
      <div className="ruler" aria-hidden="true">
        <div className="axis" />
        {ticks.map((tick) => <span key={tick} className={`tick ${tick === 0 || tick === total ? 'major' : ''}`} style={{ left: pct(tick) }} />)}
        <div className="fill" style={{ width: pct(score) }} />
        <div className="mark" style={{ left: pct(score) }} />
        {target ? <span className="target" style={{ left: pct(target) }} /> : null}
      </div>
      <div className="ruler-scale data" aria-hidden="true"><span>0</span><span>{max}</span></div>
    </div>
  );
}
