import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

// ---------- toasts & confirm dialog ----------
const UICtx = createContext(null);
export const useUI = () => useContext(UICtx);

export function UIProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null);
  const toast = useCallback((text, kind = 'ok') => {
    const id = Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'err' ? 6000 : 3200);
  }, []);
  const confirm = useCallback((text, { danger = false, okText = 'אישור' } = {}) =>
    new Promise((resolve) => setDialog({ text, danger, okText, resolve })), []);
  const close = (v) => { dialog?.resolve(v); setDialog(null); };
  return (
    <UICtx.Provider value={{ toast, confirm }}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast toast-${t.kind}`}>{t.kind === 'err' ? '⚠️' : '✅'} {t.text}</div>)}
      </div>
      {dialog && (
        <div className="modal-bg" onClick={() => close(false)}>
          <div className="modal small" role="alertdialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">{dialog.danger ? '⚠️' : '❓'}</div>
            <p className="dialog-text">{dialog.text}</p>
            <div className="row gap center">
              <button className={`btn ${dialog.danger ? 'btn-danger' : 'btn-primary'}`} autoFocus onClick={() => close(true)}>{dialog.okText}</button>
              <button className="btn btn-ghost" onClick={() => close(false)}>ביטול</button>
            </div>
          </div>
        </div>
      )}
    </UICtx.Provider>
  );
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className={`modal ${wide ? 'wide' : ''}`} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="סגור">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ---------- small components ----------
export function TeamBadge({ team, name, size = 'md', sub }) {
  if (!team && !name) return <span className="tbd">טרם נקבע</span>;
  const color = team?.color || '#94a3b8';
  return (
    <span className={`team-badge tb-${size}`}>
      {team?.icon ? <img src={team.icon} alt="" className="team-icon" /> : <span className="team-dot" style={{ background: color }} />}
      <span className="team-name">{name || team?.name}</span>
      {sub && <span className="team-sub" style={{ color }}>{sub}</span>}
    </span>
  );
}

export function StatusPill({ status }) {
  return <span className={`pill pill-${status.key}`}>{status.label}{status.note ? ` · ${status.note}` : ''}</span>;
}

export function Empty({ icon = '📭', text, children }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <p>{text}</p>
      {children}
    </div>
  );
}

export function Spinner() { return <div className="spinner" aria-label="טוען" />; }

export function Section({ title, icon, actions, children, className = '' }) {
  return (
    <section className={`card section ${className}`}>
      {(title || actions) && (
        <div className="section-head">
          <h2>{icon && <span className="sec-icon">{icon}</span>}{title}</h2>
          {actions && <div className="row gap wrap">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

// ---------- image input (resizes client-side) ----------
export function resizeImage(file, max = 512) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('יש לבחור קובץ תמונה'));
    if (file.type === 'image/svg+xml') {
      const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(file); return;
    }
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.85));
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => reject(new Error('לא ניתן לקרוא את התמונה'));
    img.src = URL.createObjectURL(file);
  });
}

export function ImageInput({ value, onChange, max = 512, label = 'העלאת תמונה', round }) {
  const ref = useRef();
  const { toast } = useUI();
  return (
    <div className="image-input">
      {value ? <img src={value} alt="" className={round ? 'round' : ''} /> : <div className={`img-ph ${round ? 'round' : ''}`}>🖼️</div>}
      <div className="col gap-s">
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => ref.current.click()}>{label}</button>
        {value && <button type="button" className="btn btn-sm btn-link danger" onClick={() => onChange(null)}>הסרה</button>}
      </div>
      <input ref={ref} type="file" accept="image/*" hidden onChange={async (e) => {
        const f = e.target.files[0]; e.target.value = '';
        if (!f) return;
        try { onChange(await resizeImage(f, max)); } catch (err) { toast(err.message, 'err'); }
      }} />
    </div>
  );
}

// ---------- unsaved-changes helper ----------
export function useDraft(source) {
  const [draft, setDraft] = useState(source);
  const srcKey = JSON.stringify(source);
  const [base, setBase] = useState(srcKey);
  useEffect(() => { if (srcKey !== base) { setDraft(JSON.parse(srcKey)); setBase(srcKey); } }, [srcKey]); // eslint-disable-line
  const dirty = JSON.stringify(draft) !== base;
  useEffect(() => {
    if (!dirty) return;
    const h = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);
  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }));
  const reset = () => setDraft(JSON.parse(base));
  return { draft, setDraft, set, dirty, reset };
}

export function SaveBar({ dirty, onSave, onReset, busy }) {
  return (
    <div className={`savebar ${dirty ? 'dirty' : ''}`}>
      <span>{dirty ? '● יש שינויים שלא נשמרו' : '✓ הכול שמור'}</span>
      <div className="row gap">
        {dirty && <button className="btn btn-ghost btn-sm" onClick={onReset}>ביטול שינויים</button>}
        <button className="btn btn-primary btn-sm" disabled={!dirty || busy} onClick={onSave}>{busy ? 'שומר…' : 'שמירה'}</button>
      </div>
    </div>
  );
}

// ---------- confetti ----------
export function Confetti({ run, duration = 4500 }) {
  const ref = useRef();
  useEffect(() => {
    if (!run) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const c = ref.current, ctx = c.getContext('2d');
    let w = (c.width = innerWidth), h = (c.height = innerHeight);
    const colors = ['#facc15', '#f97316', '#1d4ed8', '#16a34a', '#db2777', '#ffffff'];
    const parts = Array.from({ length: 180 }, () => ({
      x: Math.random() * w, y: -20 - Math.random() * h * 0.6, r: 4 + Math.random() * 6, c: colors[(Math.random() * colors.length) | 0],
      vx: -2 + Math.random() * 4, vy: 2 + Math.random() * 4, a: Math.random() * 6, va: -0.2 + Math.random() * 0.4,
    }));
    const t0 = performance.now();
    let raf;
    const tick = (t) => {
      ctx.clearRect(0, 0, w, h);
      const fade = Math.max(0, 1 - (t - t0 - duration + 1200) / 1200);
      ctx.globalAlpha = Math.min(1, fade);
      for (const p of parts) {
        p.x += p.vx; p.y += p.vy; p.a += p.va; p.vy += 0.03;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore();
      }
      if (t - t0 < duration) raf = requestAnimationFrame(tick); else ctx.clearRect(0, 0, w, h);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run, duration]);
  return <canvas ref={ref} className="confetti" aria-hidden="true" />;
}

export function useCountdown(date, time) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);
  if (!date) return null;
  const target = new Date(`${date}T${time || '08:00'}:00`).getTime();
  if (isNaN(target)) return null;
  const d = Math.max(0, target - now);
  return { done: d === 0, days: Math.floor(d / 864e5), hours: Math.floor(d / 36e5) % 24, mins: Math.floor(d / 6e4) % 60, secs: Math.floor(d / 1e3) % 60 };
}
