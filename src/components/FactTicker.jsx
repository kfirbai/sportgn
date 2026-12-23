import { useEffect, useState } from 'react';
import { FACTS } from '../facts.js';

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// מפרק למילים, כדי שכל מילה תיכנס באנימציה משלה
const toWords = (text) => text.split('*').flatMap((part, i) => part.split(' ').filter(Boolean).map((w) => ({ w, hl: i % 2 === 1 })));

const SHOW_MS = 8000;

export function FactTicker() {
  const [facts] = useState(() => shuffle(FACTS));
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const next = () => setI((n) => (n + 1) % facts.length);
  useEffect(() => {
    if (paused) return;
    const t = setTimeout(next, SHOW_MS);
    return () => clearTimeout(t);
  }, [i, paused]); // eslint-disable-line
  const [icon, text] = facts[i];
  return (
    <button
      type="button" className="fact" onClick={next} title="לעובדה הבאה"
      onPointerEnter={(e) => e.pointerType === 'mouse' && setPaused(true)} onPointerLeave={() => setPaused(false)}
    >
      <span key={`i${i}`} className="fact-icon" aria-hidden="true">{icon}</span>
      <span key={`t${i}`} className="fact-text">
        {toWords(text).map(({ w, hl }, n) => (
          <span key={n}><span className={`fact-word ${hl ? 'hl' : ''}`} style={{ animationDelay: `${n * 55}ms` }}>{w}</span>{' '}</span>
        ))}
      </span>
      <span key={`s${i}`} className="fact-shine" aria-hidden="true" />
    </button>
  );
}
