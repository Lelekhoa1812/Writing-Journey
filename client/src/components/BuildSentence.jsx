import { useEffect } from 'react';

// Tap a tile to fill the next free blank. Tap a filled blank to send its tile back.
export default function BuildSentence({ items, value, onChange }) {
  useEffect(() => {
    if (!value || value.length !== items.length) onChange(items.map((item) => Array(item.blanks).fill(null)));
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = value && value.length === items.length ? value : items.map((item) => Array(item.blanks).fill(null));

  function place(row, tileIndex) {
    const next = rows.map((slots) => [...slots]);
    const free = next[row].indexOf(null);
    if (free === -1 || next[row].includes(tileIndex)) return;
    next[row][free] = tileIndex;
    onChange(next);
  }
  function clear(row, slot) {
    const next = rows.map((slots) => [...slots]);
    next[row][slot] = null;
    onChange(next);
  }
  function reset(row) {
    const next = rows.map((slots) => [...slots]);
    next[row] = Array(items[row].blanks).fill(null);
    onChange(next);
  }

  return (
    <div className="build">
      {items.map((item, row) => {
        const slots = rows[row];
        const full = slots.every((slot) => slot !== null);
        return (
          <fieldset key={row} className="build-item" style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <legend className="data faint" style={{ padding: 0, marginBottom: '0.375rem' }}>{`Item ${row + 1} of ${items.length}`}</legend>
            <p className="build-ctx">{item.context}</p>
            <div className="build-line">
              {item.prefix ? <span>{item.prefix}</span> : null}
              {slots.map((slot, index) => (
                <button key={index} type="button" className={`slot ${slot !== null ? 'filled' : ''}`} onClick={() => slot !== null && clear(row, index)} aria-label={slot !== null ? `Blank ${index + 1}: ${item.tiles[slot]}. Remove` : `Blank ${index + 1}, empty`}>
                  {slot !== null ? item.tiles[slot] : ''}
                </button>
              ))}
              {item.suffix ? <span>{item.suffix}</span> : null}
            </div>
            <div className="bank" role="group" aria-label="Tiles">
              {item.tiles.map((tile, index) => (
                <button key={index} type="button" className="tile" aria-disabled={slots.includes(index) || full} onClick={() => { if (!slots.includes(index) && !full) place(row, index); }}>{tile}</button>
              ))}
            </div>
            <div className="build-row">
              <button type="button" className="btn quiet small" onClick={() => reset(row)} disabled={slots.every((slot) => slot === null)}>Clear item</button>
              <span className="data faint">{slots.filter((slot) => slot !== null).length} of {slots.length} placed</span>
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}

export function tilesToAnswers(items, rows) {
  return items.map((item, row) => (rows?.[row] || []).map((index) => (index === null ? '' : item.tiles[index])));
}

export function allPlaced(rows) {
  return Boolean(rows?.length) && rows.every((slots) => slots.every((slot) => slot !== null));
}
