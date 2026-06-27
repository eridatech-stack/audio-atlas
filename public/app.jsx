// =============================================================
//  The Audio Atlas — Tour Studio (v2, multi-user)
//  -----------------------------------------------------------
//  Single-file React app loaded via Babel standalone.
//  Talks to the backend at /api/* and (when published) /g/:slug.
// =============================================================

const { useState, useEffect, useRef, useCallback } = React;

// =========================== API CLIENT ===========================

async function api(method, path, body) {
  const opts = { method, credentials: 'include', headers: {} };
  if (body !== undefined && !(body instanceof FormData)) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  } else if (body instanceof FormData) {
    opts.body = body;
  }
  const r = await fetch(path, opts);
  const text = await r.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!r.ok) {
    const msg = (data && data.error) || `${r.status} ${r.statusText}`;
    throw new Error(msg);
  }
  return data;
}

// ========================== CONSTANTS ==========================

const MOODS = [
  { value: 'reverent',    label: 'Reverent',     desc: 'hushed, contemplative',     sound: 'wind, distant birds, occasional church bell' },
  { value: 'scholarly',   label: 'Scholarly',    desc: 'intellectual, warm',        sound: 'soft ambient room tone, faint footsteps on stone' },
  { value: 'majestic',    label: 'Majestic',     desc: 'grand, elevated',           sound: 'distant single bell, low sustained drone' },
  { value: 'mystical',    label: 'Mystical',     desc: 'wonder, intimate',          sound: 'low sustained organ-like tone, very soft' },
  { value: 'melancholic', label: 'Melancholic',  desc: 'wistful, soft',             sound: 'soft melancholy piano motif' },
  { value: 'playful',     label: 'Playful',      desc: 'light, curious',            sound: 'light strings or duduk flourish' },
  { value: 'dramatic',    label: 'Dramatic',     desc: 'vivid, intense',            sound: 'string swell, building tension' },
];

const DEFAULT_VOICE_SETTINGS = { stability: 0.5, similarity_boost: 0.75, style: 0.0, use_speaker_boost: true };

// =========================== ICONS ===========================
const Icon = ({ name, size = 16, ...props }) => {
  const paths = {
    plus: <><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></>,
    play: <polygon points="5 3 19 12 5 21 5 3"/>,
    pause: <><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></>,
    trash: <><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></>,
    download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></>,
    sparkles: <path d="M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3z"/>,
    map: <><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></>,
    clock: <><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></>,
    file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></>,
    headphones: <path d="M3 18v-6a9 9 0 0 1 18 0v6 M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>,
    mic: <><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></>,
    music: <><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></>,
    volume: <><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></>,
    refresh: <><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></>,
    x: <><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="18" x2="18" y2="6"/></>,
    pin: <><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></>,
    eye: <><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></>,
    key: <><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/></>,
    check: <polyline points="20 6 9 17 4 12"/>,
    alert: <><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></>,
    folder: <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>,
    upload: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></>,
    image: <><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></>,
    qr: <><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><line x1="14" y1="14" x2="14" y2="21"/><line x1="18" y1="14" x2="18" y2="18"/><line x1="21" y1="18" x2="21" y2="21"/><line x1="18" y1="21" x2="14" y2="21"/></>,
    globe: <><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></>,
    external: <><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></>,
    chevronLeft: <polyline points="15 18 9 12 15 6"/>,
    user: <><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></>,
    logout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></>,
    history: <><path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/><polyline points="12 7 12 12 16 14"/></>,
    share: <><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></>,
    copy: <><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></>,
  };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      {paths[name]}
    </svg>
  );
};

// ========================== UTIL ==========================

const cleanForTTS = (text) => (text || '').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
const formatTime = (s) => isFinite(s) ? `${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}` : '0:00';

function renderNarration(text) {
  const parts = (text || '').split(/(\[[^\]]+\])/g);
  return parts.map((part, i) =>
    part.startsWith('[') && part.endsWith(']')
      ? <span key={i} className="stage-direction">{part}</span>
      : <span key={i}>{part}</span>
  );
}

// ========================== AUTH SCREEN ==========================

function AuthScreen({ onLogin }) {
  const [mode, setMode] = useState('login');  // 'login' | 'signup'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const path = mode === 'login' ? '/api/auth/login' : '/api/auth/signup';
      const body = mode === 'login' ? { email, password } : { email, password, name };
      const res = await api('POST', path, body);
      onLogin(res.user);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div style={{ maxWidth: 440, width: '100%' }}>
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <Icon name="headphones" size={32} style={{ color: 'var(--terracotta)' }} />
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 42, fontWeight: 500, margin: '8px 0 4px', letterSpacing: '-0.02em' }}>
            The Audio Atlas
          </h1>
          <p style={{ fontFamily: 'var(--font-display)', fontStyle: 'italic', color: 'var(--ink-soft)', margin: 0 }}>
            Compose audio guides for your tours.
          </p>
        </div>

        <div style={{ background: 'var(--paper)', border: '1px solid var(--line)', padding: 32 }}>
          <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid var(--line)', marginBottom: 24 }}>
            <button className={`tab ${mode === 'login' ? 'active' : ''}`} onClick={() => setMode('login')}>Sign in</button>
            <button className={`tab ${mode === 'signup' ? 'active' : ''}`} onClick={() => setMode('signup')}>Create account</button>
          </div>

          <form onSubmit={submit}>
            {mode === 'signup' && (
              <div style={{ marginBottom: 16 }}>
                <label className="field-label">Your name</label>
                <input className="input" value={name} onChange={e => setName(e.target.value)} placeholder="Optional" autoComplete="name" />
              </div>
            )}
            <div style={{ marginBottom: 16 }}>
              <label className="field-label">Email</label>
              <input className="input" type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" />
            </div>
            <div style={{ marginBottom: 24 }}>
              <label className="field-label">Password</label>
              <input className="input" type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
              {mode === 'signup' && <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>At least 8 characters.</p>}
            </div>

            {error && <div className="pill pill-error" style={{ marginBottom: 16, display: 'block' }}>⚠ {error}</div>}

            <button type="submit" className="btn-primary" disabled={busy} style={{ width: '100%', justifyContent: 'center' }}>
              {busy ? <><Icon name="refresh" size={16} className="spin" /> Working...</> : (mode === 'login' ? 'Sign in' : 'Create account')}
            </button>
          </form>
        </div>

        <p className="muted italic" style={{ textAlign: 'center', marginTop: 24, fontSize: 13 }}>
          Self-hosted. Your data stays on your server.
        </p>
      </div>
    </div>
  );
}

// ========================== TOUR LIST ==========================

function TourList({ onOpen, onNew, refreshKey }) {
  const [data, setData] = useState({ owned: [], shared: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { setData(await api('GET', '/api/tours')); setError(null); }
    catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load, refreshKey]);

  const createNew = async () => {
    try {
      const { id } = await api('POST', '/api/tours', { title: 'New Tour', subtitle: '', data: { stops: [] } });
      onOpen(id);
    } catch (e) { setError(e.message); }
  };

  const duplicate = async (tourId) => {
    if (!confirm('Make a copy of this tour?')) return;
    try { const { id } = await api('POST', `/api/tours/${tourId}/duplicate`); onOpen(id); }
    catch (e) { setError(e.message); }
  };

  const archive = async (tourId) => {
    if (!confirm('Archive this tour? It will be hidden but not deleted.')) return;
    try { await api('DELETE', `/api/tours/${tourId}`); load(); }
    catch (e) { setError(e.message); }
  };

  if (loading) return <div style={{ padding: 64, textAlign: 'center' }}><Icon name="refresh" className="spin" /></div>;

  return (
    <div className="fade-in">
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, marginBottom: 24 }}>
        <span className="section-marker">§ TOURS</span>
        <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 36, margin: 0, fontWeight: 500 }}>Your tours</h2>
        <div style={{ marginLeft: 'auto' }}>
          <button className="btn-primary" onClick={createNew}>
            <Icon name="plus" size={16} /> New tour
          </button>
        </div>
      </div>

      {error && <div className="pill pill-error" style={{ marginBottom: 16 }}>⚠ {error}</div>}

      {data.owned.length === 0 && data.shared.length === 0 ? (
        <div style={{ background: 'var(--paper)', border: '1px dashed var(--line)', padding: 48, textAlign: 'center' }}>
          <p style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontStyle: 'italic', color: 'var(--ink-soft)', margin: 0 }}>
            No tours yet.
          </p>
          <p className="muted" style={{ margin: '8px 0 20px' }}>Create your first tour, or generate one from a description.</p>
          <button className="btn-primary" onClick={createNew}>
            <Icon name="plus" size={16} /> New tour
          </button>
        </div>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16 }}>
            {data.owned.map(t => (
              <TourCard key={t.id} tour={t} onOpen={() => onOpen(t.id)} onDuplicate={() => duplicate(t.id)} onArchive={() => archive(t.id)} mine />
            ))}
          </div>
          {data.shared.length > 0 && (
            <div style={{ marginTop: 48 }}>
              <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 24, margin: '0 0 16px' }}>Shared with you</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16 }}>
                {data.shared.map(t => (
                  <TourCard key={t.id} tour={t} onOpen={() => onOpen(t.id)} mine={false} />
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function TourCard({ tour, onOpen, onDuplicate, onArchive, mine }) {
  return (
    <div style={{ background: 'var(--paper)', border: '1px solid var(--line)', padding: 20, position: 'relative', transition: 'all 0.2s' }}>
      <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 22, margin: '0 0 4px', fontWeight: 500, lineHeight: 1.1, cursor: 'pointer' }} onClick={onOpen}>
        {tour.title || 'Untitled'}
      </h3>
      {tour.subtitle && <p style={{ fontFamily: 'var(--font-display)', fontStyle: 'italic', color: 'var(--ink-soft)', margin: '0 0 12px', fontSize: 14 }}>{tour.subtitle}</p>}
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--ink-faint)', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
        Updated {new Date(tour.updated_at).toLocaleDateString()} {!mine && tour.shared_by && ` · shared by ${tour.shared_by}`}
      </div>
      <div style={{ display: 'flex', gap: 6, marginTop: 16 }}>
        <button className="btn-ghost btn-sm" onClick={onOpen} style={{ flex: 1 }}>Open</button>
        {mine && <button className="btn-ghost btn-sm" onClick={onDuplicate} title="Duplicate"><Icon name="copy" size={11} /></button>}
        {mine && <button className="btn-ghost btn-sm" onClick={onArchive} title="Archive"><Icon name="trash" size={11} /></button>}
      </div>
    </div>
  );
}

// ========================== SETTINGS ==========================

function SettingsModal({ open, onClose, user, onUpdate }) {
  const [elevenKey, setElevenKey] = useState('');
  const [claudeKey, setClaudeKey] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [showPwd, setShowPwd] = useState(false);
  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [pwdMsg, setPwdMsg] = useState(null);

  if (!open) return null;

  const saveKeys = async () => {
    const body = {};
    if (elevenKey) body.elevenLabsKey = elevenKey;
    if (claudeKey) body.anthropicKey = claudeKey;
    if (Object.keys(body).length === 0) return;
    try {
      await api('PATCH', '/api/auth/me', body);
      setElevenKey(''); setClaudeKey('');
      onUpdate();
    } catch (e) { alert(e.message); }
  };

  const clearKey = async (which) => {
    if (!confirm(`Remove your stored ${which === 'eleven' ? 'ElevenLabs' : 'Anthropic'} key?`)) return;
    try {
      await api('PATCH', '/api/auth/me', which === 'eleven' ? { clearElevenLabsKey: true } : { clearClaudeKey: true });
      onUpdate();
    } catch (e) { alert(e.message); }
  };

  const testEleven = async () => {
    setTesting(true); setTestResult(null);
    try {
      const data = await api('GET', '/api/tts/user-info');
      const sub = data.subscription;
      const used = sub?.character_count ?? 0;
      const limit = sub?.character_limit ?? 0;
      setTestResult({ ok: true, msg: `${used.toLocaleString()} / ${limit.toLocaleString()} characters used` });
    } catch (e) { setTestResult({ ok: false, msg: e.message }); }
    finally { setTesting(false); }
  };

  const changePassword = async () => {
    setPwdMsg(null);
    if (newPwd.length < 8) { setPwdMsg({ ok: false, msg: 'New password must be 8+ chars.' }); return; }
    try {
      await api('POST', '/api/auth/change-password', { oldPassword: oldPwd, newPassword: newPwd });
      setPwdMsg({ ok: true, msg: 'Password updated. Other sessions signed out.' });
      setOldPwd(''); setNewPwd('');
    } catch (e) { setPwdMsg({ ok: false, msg: e.message }); }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 28, margin: 0, fontWeight: 500 }}>Settings</h2>
          <button className="modal-close" onClick={onClose}><Icon name="x" size={20} /></button>
        </div>
        <div className="modal-body">

          <div style={{ marginBottom: 24 }}>
            <p className="muted" style={{ marginTop: 0 }}>
              Signed in as <strong>{user.email}</strong> ({user.role}).
            </p>
          </div>

          <div style={{ marginBottom: 28 }}>
            <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 20, margin: '0 0 8px', fontWeight: 500 }}>
              <Icon name="key" size={14} style={{ marginRight: 8 }} /> ElevenLabs API key
              {user.hasElevenLabsKey && <span className="pill pill-success" style={{ marginLeft: 8 }}>set</span>}
            </h3>
            <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
              Required for audio generation. Get yours at <a href="https://elevenlabs.io/app/settings/api-keys" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--terracotta)' }}>elevenlabs.io</a>. Stored encrypted on the server.
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="input" type="password" value={elevenKey} onChange={e => setElevenKey(e.target.value)} placeholder={user.hasElevenLabsKey ? '(set — paste a new one to replace)' : 'sk-...'} style={{ flex: 1 }} />
              {user.hasElevenLabsKey && (
                <button className="btn-ghost btn-sm" onClick={() => clearKey('eleven')}>Remove</button>
              )}
            </div>
            {user.hasElevenLabsKey && (
              <div style={{ marginTop: 8 }}>
                <button className="btn-ghost btn-sm" onClick={testEleven} disabled={testing}>
                  {testing ? <Icon name="refresh" size={11} className="spin" /> : 'Test connection'}
                </button>
                {testResult && (
                  <span className={`pill ${testResult.ok ? 'pill-success' : 'pill-error'}`} style={{ marginLeft: 8 }}>
                    {testResult.ok ? '✓ ' : '⚠ '}{testResult.msg}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="divider" />

          <div style={{ marginBottom: 28 }}>
            <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 20, margin: '0 0 8px', fontWeight: 500 }}>
              <Icon name="sparkles" size={14} style={{ marginRight: 8 }} /> Anthropic API key
              {user.hasClaudeKey && <span className="pill pill-success" style={{ marginLeft: 8 }}>set</span>}
            </h3>
            <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
              For AI script drafting and generating tours from descriptions. Get one at <a href="https://console.anthropic.com" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--terracotta)' }}>console.anthropic.com</a>.
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="input" type="password" value={claudeKey} onChange={e => setClaudeKey(e.target.value)} placeholder={user.hasClaudeKey ? '(set — paste a new one to replace)' : 'sk-ant-...'} style={{ flex: 1 }} />
              {user.hasClaudeKey && <button className="btn-ghost btn-sm" onClick={() => clearKey('claude')}>Remove</button>}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}>
            <button className="btn-primary" onClick={saveKeys} disabled={!elevenKey && !claudeKey}>
              Save keys
            </button>
          </div>

          <div className="divider" />

          <div>
            <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 20, margin: '0 0 8px', fontWeight: 500 }}>Password</h3>
            {!showPwd ? (
              <button className="btn-ghost btn-sm" onClick={() => setShowPwd(true)}>Change password</button>
            ) : (
              <>
                <label className="field-label">Current</label>
                <input className="input" type="password" value={oldPwd} onChange={e => setOldPwd(e.target.value)} style={{ marginBottom: 12 }} />
                <label className="field-label">New (8+ chars)</label>
                <input className="input" type="password" value={newPwd} onChange={e => setNewPwd(e.target.value)} style={{ marginBottom: 12 }} />
                {pwdMsg && <div className={`pill ${pwdMsg.ok ? 'pill-success' : 'pill-error'}`} style={{ marginBottom: 12 }}>{pwdMsg.msg}</div>}
                <button className="btn-primary btn-sm" onClick={changePassword}>Update</button>
                <button className="btn-ghost btn-sm" onClick={() => setShowPwd(false)} style={{ marginLeft: 8 }}>Cancel</button>
              </>
            )}
          </div>

        </div>
      </div>
    </div>
  );
}

// ========================== TOUR EDITOR ==========================

function TourEditor({ tourId, user, onBack, onUserUpdate }) {
  const [tour, setTour] = useState(null);
  const [tracks, setTracks] = useState(null);
  const [access, setAccess] = useState('view');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [view, setView] = useState('setup');
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(null);
  const [generationProgress, setGenerationProgress] = useState('');
  const [voices, setVoices] = useState([]);
  const [voiceId, setVoiceId] = useState('');
  const [voiceSettings, setVoiceSettings] = useState(DEFAULT_VOICE_SETTINGS);
  const [showVoicePicker, setShowVoicePicker] = useState(false);
  const [showPublish, setShowPublish] = useState(false);
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [editingTrackId, setEditingTrackId] = useState(null);
  const [playingTrackId, setPlayingTrackId] = useState(null);
  const audioRef = useRef(null);

  const canEdit = access === 'owner' || access === 'edit';

  // Load tour
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api('GET', `/api/tours/${tourId}`);
      setTour(data.tour);
      setTracks(data.tracks);
      setAccess(data.access);
      setError(null);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [tourId]);
  useEffect(() => { reload(); }, [reload]);

  // Load voices
  useEffect(() => {
    if (!user.hasElevenLabsKey) return;
    api('GET', '/api/tts/voices').then(d => setVoices(d.voices || [])).catch(() => {});
  }, [user.hasElevenLabsKey]);

  // Init voice + settings from user profile
  useEffect(() => {
    if (user.voiceId && !voiceId) setVoiceId(user.voiceId);
    if (user.voiceSettings) {
      try {
        const parsed = typeof user.voiceSettings === 'string' ? JSON.parse(user.voiceSettings) : user.voiceSettings;
        if (parsed) setVoiceSettings({ ...DEFAULT_VOICE_SETTINGS, ...parsed });
      } catch {}
    }
  }, [user, voiceId]);

  // Persist voice prefs back to user profile when changed
  useEffect(() => {
    if (!voiceId) return;
    api('PATCH', '/api/auth/me', { voiceId, voiceSettings }).catch(() => {});
  }, [voiceId, voiceSettings]);

  // Auto-save tour structure (debounced)
  const saveTimerRef = useRef(null);
  const saveTour = useCallback(async (next) => {
    if (!canEdit) return;
    setSaving(true);
    try {
      await api('PUT', `/api/tours/${tourId}`, {
        title: next.title, subtitle: next.subtitle, stops: next.stops,
      });
    } catch (e) { setError(`Auto-save: ${e.message}`); }
    finally { setSaving(false); }
  }, [tourId, canEdit]);

  const updateTour = (next) => {
    setTour(next);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => saveTour(next), 1500);
  };

  // ----- Stop management -----
  const addStop = () => {
    const newId = tour.stops.length ? Math.max(...tour.stops.map(s => s.id)) + 1 : 1;
    updateTour({ ...tour, stops: [...tour.stops, { id: newId, name: '', location: '', duration: 3, mood: 'reverent', notes: '', lat: null, lng: null, photos: [] }] });
  };
  const updateStop = (id, field, value) => {
    updateTour({ ...tour, stops: tour.stops.map(s => s.id === id ? { ...s, [field]: value } : s) });
  };
  const removeStop = (id) => {
    updateTour({ ...tour, stops: tour.stops.filter(s => s.id !== id) });
  };
  const moveStop = (id, dir) => {
    const idx = tour.stops.findIndex(s => s.id === id);
    if (idx < 0) return;
    const j = idx + dir;
    if (j < 0 || j >= tour.stops.length) return;
    const next = [...tour.stops];
    [next[idx], next[j]] = [next[j], next[idx]];
    updateTour({ ...tour, stops: next });
  };

  // ----- Script generation -----
  const generateScript = async () => {
    if (!user.hasClaudeKey) { setError('Add an Anthropic API key in Settings first.'); return; }
    if (tour.stops.length === 0 || tour.stops.some(s => !s.name.trim())) {
      setError('Every stop needs a name.'); return;
    }
    setError(null);
    setGenerating('script');
    try {
      const newTracks = [];
      setGenerationProgress('Drafting welcome...');
      const welcomeText = await aiText(`You are writing the welcome track for an audio tour titled "${tour.title}" — ${tour.subtitle}. The tour visits ${tour.stops.length} stops: ${tour.stops.map(s => s.name).join(', ')}.\n\nWrite a warm, unhurried welcome narration of about 90-110 words. Set expectations. End by telling the listener to press play on the next track when they arrive at the first stop. Use conversational second-person voice. No markdown.`);
      newTracks.push({ id: 'welcome', type: 'welcome', title: 'Welcome', duration: 1.5, text: welcomeText, soundDesign: 'Signature musical motif fades in 3 seconds, ducks under voice.', direction: 'Warm, smiling, unhurried.' });

      for (let i = 0; i < tour.stops.length; i++) {
        const stop = tour.stops[i];
        if (i > 0) {
          setGenerationProgress(`Drafting drive to ${stop.name}...`);
          const transit = await aiText(`Write a short transit narration (60-90 words) bridging the drive from ${tour.stops[i-1].name} to ${stop.name}. Mention landscape or context, tease what's coming. Notes about upcoming stop: ${stop.notes}. Conversational. No markdown.`);
          newTracks.push({ id: `transit-${i}`, type: 'transit', title: `Drive: ${tour.stops[i-1].name} → ${stop.name}`, duration: 1.5, text: transit, soundDesign: 'Silence — voice only.', direction: 'Conversational, looking ahead.' });
        }
        setGenerationProgress(`Drafting ${stop.name}...`);
        const moodInfo = MOODS.find(m => m.value === stop.mood) || MOODS[0];
        const stopText = await aiText(`Write an audio tour narration for ${stop.name} in ${stop.location || 'the area'}. Target: ${stop.duration} minutes (about ${stop.duration * 140} words). Mood: ${stop.mood} (${moodInfo.desc}).\n\nNotes: ${stop.notes || '(write from general knowledge)'}\n\nRequirements:\n- Open by orienting the listener\n- Weave history naturally, not as a list\n- 1-2 sensory cues\n- One [Pause.] direction\n- End with what to do next\n- Second-person, conversational. Spoken words with [stage directions] in brackets.`);
        newTracks.push({ id: `stop-${stop.id}`, type: 'stop', title: stop.name, location: stop.location, duration: stop.duration, mood: stop.mood, text: stopText, soundDesign: moodInfo.sound, direction: `${moodInfo.desc}. Pace slightly slower than conversation.` });
      }
      setGenerationProgress('Drafting closing...');
      const closing = await aiText(`Write the closing track for "${tour.title}". Visited: ${tour.stops.map(s => s.name).join(', ')}.\n\n90-120 words. Pull a thread through the journey. End with genuine thanks. No markdown.`);
      newTracks.push({ id: 'closing', type: 'closing', title: 'Closing', duration: 1.5, text: closing, soundDesign: 'Signature musical motif returns, fades over 5 seconds.', direction: 'Warm, conclusive.' });

      // Save script version to server
      await api('POST', `/api/tours/${tourId}/scripts`, { tracks: newTracks, note: 'Initial AI draft' });
      setTracks(newTracks);
      setView('preview');
    } catch (e) {
      setError('Script generation failed: ' + e.message);
    } finally {
      setGenerating(null);
      setGenerationProgress('');
    }
  };

  const aiText = async (prompt) => {
    const r = await api('POST', '/api/ai/claude', { prompt, maxTokens: 1500 });
    return r.text;
  };

  const updateTrackText = async (trackId, newText) => {
    const next = tracks.map(t => t.id === trackId ? { ...t, text: newText } : t);
    setTracks(next);
    // Save as new version when editing
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      try { await api('POST', `/api/tours/${tourId}/scripts`, { tracks: next, note: 'Manual edit' }); }
      catch (e) { setError(e.message); }
    }, 2000);
  };

  // ----- Audio synthesis -----
  const synthesizeTrack = async (track) => {
    if (!user.hasElevenLabsKey) { setError('Add an ElevenLabs API key in Settings first.'); return; }
    if (!voiceId) { setShowVoicePicker(true); return; }
    setError(null);
    setGenerating(`audio-${track.id}`);
    try {
      const voice = voices.find(v => v.voice_id === voiceId);
      await api('POST', `/api/tts/synth/${tourId}`, {
        trackId: track.id, text: cleanForTTS(track.text), voiceId,
        voiceName: voice?.name, voiceSettings,
      });
      // Refresh to pick up the new audio URL
      reload();
    } catch (e) { setError(e.message); }
    finally { setGenerating(null); }
  };

  const synthesizeAll = async () => {
    if (!user.hasElevenLabsKey) { setError('Add an ElevenLabs API key in Settings first.'); return; }
    if (!voiceId) { setShowVoicePicker(true); return; }
    setError(null);
    setGenerating('audio-all');
    try {
      for (let i = 0; i < tracks.length; i++) {
        const t = tracks[i];
        if (t.audioUrl) continue;
        setGenerationProgress(`Synthesizing ${i+1}/${tracks.length}: ${t.title}`);
        const voice = voices.find(v => v.voice_id === voiceId);
        await api('POST', `/api/tts/synth/${tourId}`, {
          trackId: t.id, text: cleanForTTS(t.text), voiceId,
          voiceName: voice?.name, voiceSettings,
        });
      }
      reload();
    } catch (e) { setError(e.message); }
    finally { setGenerating(null); setGenerationProgress(''); }
  };

  const playTrack = (track) => {
    if (!track.audioUrl) return;
    if (playingTrackId === track.id && audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
      setPlayingTrackId(null);
      return;
    }
    if (audioRef.current) audioRef.current.pause();
    audioRef.current = new Audio(track.audioUrl);
    audioRef.current.onended = () => setPlayingTrackId(null);
    audioRef.current.play().catch(() => {});
    setPlayingTrackId(track.id);
  };

  if (loading) return <div style={{ padding: 64, textAlign: 'center' }}><Icon name="refresh" className="spin" /></div>;
  if (!tour) return <div style={{ padding: 64 }}>{error || 'Tour not found.'}</div>;

  const audioCount = tracks ? tracks.filter(t => t.audioUrl).length : 0;

  return (
    <div className="fade-in">
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24 }}>
        <button className="btn-ghost btn-sm" onClick={onBack}><Icon name="chevronLeft" size={14} /> All tours</button>
        <span style={{ flex: 1 }} />
        <span className="muted" style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
          {saving ? 'Saving...' : 'Saved'}
        </span>
      </div>

      {tracks && (
        <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid var(--line)', marginBottom: 24 }}>
          <button className={`tab ${view === 'setup' ? 'active' : ''}`} onClick={() => setView('setup')}>Itinerary</button>
          <button className={`tab ${view === 'preview' ? 'active' : ''}`} onClick={() => setView('preview')}>Script & audio</button>
        </div>
      )}

      {error && <div className="pill pill-error" style={{ marginBottom: 16 }}>⚠ {error}</div>}

      {view === 'setup' && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, marginBottom: 32 }}>
            <div>
              <label className="field-label">Title</label>
              <input className="input" value={tour.title} onChange={e => updateTour({ ...tour, title: e.target.value })} disabled={!canEdit} />
            </div>
            <div>
              <label className="field-label">Subtitle</label>
              <input className="input" value={tour.subtitle || ''} onChange={e => updateTour({ ...tour, subtitle: e.target.value })} disabled={!canEdit} />
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 28, marginBottom: 24 }}>
            {tour.stops.map((stop, idx) => (
              <StopEditor
                key={stop.id}
                tourId={tourId}
                stop={stop}
                idx={idx}
                isFirst={idx === 0}
                isLast={idx === tour.stops.length - 1}
                onUpdate={updateStop}
                onRemove={removeStop}
                onMove={moveStop}
                onPhotoChange={reload}
                canEdit={canEdit}
              />
            ))}
          </div>

          {tour.stops.length === 0 && (
            <div style={{ background: 'var(--paper)', border: '1px dashed var(--line)', padding: 40, textAlign: 'center', marginBottom: 24 }}>
              <p style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontStyle: 'italic', color: 'var(--ink-soft)', margin: '0 0 16px' }}>A blank canvas.</p>
              <button className="btn-primary btn-sm" onClick={addStop} disabled={!canEdit}>
                <Icon name="plus" size={14} /> Add your first stop
              </button>
            </div>
          )}

          {canEdit && tour.stops.length > 0 && (
            <button onClick={addStop} style={{
              background: 'transparent', border: '1px dashed var(--line)', padding: '16px 24px',
              width: '100%', fontFamily: 'var(--font-display)', fontSize: 16, color: 'var(--ink-soft)', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            }}>
              <Icon name="plus" size={16} /> Add another stop
            </button>
          )}

          <div style={{ borderTop: '1px solid var(--line)', paddingTop: 24, marginTop: 32, display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button className="btn-ghost" onClick={() => setShowGenerateModal(true)} disabled={!canEdit}>
              <Icon name="sparkles" size={14} /> Generate from description
            </button>
            <button className="btn-primary" onClick={generateScript} disabled={!canEdit || generating !== null || tour.stops.length === 0}>
              {generating === 'script' ? <><Icon name="refresh" size={16} className="spin" /> {generationProgress}</> : <><Icon name="sparkles" size={16} /> Generate scripts</>}
            </button>
          </div>
        </>
      )}

      {view === 'preview' && tracks && (
        <>
          <section style={{ background: 'var(--paper)', padding: 16, marginBottom: 24, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', border: '1px solid var(--line)' }}>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-soft)', letterSpacing: '0.15em', textTransform: 'uppercase' }}>
              {audioCount} / {tracks.length} audio ready
            </span>
            <span style={{ flex: 1 }} />
            <button className="btn-ghost btn-sm" onClick={() => setShowVoicePicker(true)}>
              <Icon name="mic" size={12} /> {voices.find(v => v.voice_id === voiceId)?.name || 'Pick voice'}
            </button>
            <button className="btn-primary btn-sm" onClick={synthesizeAll} disabled={!canEdit || generating !== null} style={{ padding: '8px 16px', fontSize: 13 }}>
              {generating === 'audio-all' ? <><Icon name="refresh" size={12} className="spin" /> {generationProgress}</> : <><Icon name="sparkles" size={12} /> Generate all audio</>}
            </button>
            <button className="btn-primary btn-sm" onClick={() => setShowPublish(true)} disabled={audioCount === 0} style={{ padding: '8px 16px', fontSize: 13 }}>
              <Icon name="globe" size={12} /> Publish
            </button>
          </section>

          {tracks.map((track, idx) => (
            <div key={track.id} className={`track-row ${track.type}`}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, marginBottom: 12 }}>
                <div style={{ flex: '0 0 60px', fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--ink-soft)', letterSpacing: '0.15em' }}>
                  {String(idx).padStart(2, '0')}
                  <div style={{ color: 'var(--terracotta)', marginTop: 2, textTransform: 'uppercase' }}>{track.type}</div>
                </div>
                <div style={{ flex: 1 }}>
                  <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 22, margin: '0 0 4px', fontWeight: 500 }}>{track.title}</h3>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--ink-soft)', letterSpacing: '0.05em' }}>
                    ~{track.duration} min · {track.mood || '—'} · {cleanForTTS(track.text).length} chars
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {canEdit && (
                    <button className="btn-icon" onClick={() => setEditingTrackId(editingTrackId === track.id ? null : track.id)}>
                      <Icon name={editingTrackId === track.id ? 'check' : 'eye'} size={14} />
                    </button>
                  )}
                  {track.audioUrl && (
                    <button className="btn-icon" onClick={() => playTrack(track)}>
                      <Icon name={playingTrackId === track.id ? 'pause' : 'play'} size={14} />
                    </button>
                  )}
                  {canEdit && (
                    <button className="btn-icon" onClick={() => synthesizeTrack(track)} disabled={generating !== null}
                            style={track.audioUrl ? { borderColor: 'var(--moss)', color: 'var(--moss)' } : {}}>
                      {generating === `audio-${track.id}` ? <Icon name="refresh" size={14} className="spin" /> : <Icon name={track.audioUrl ? 'refresh' : 'sparkles'} size={14} />}
                    </button>
                  )}
                </div>
              </div>
              {editingTrackId === track.id ? (
                <textarea className="textarea" value={track.text} onChange={e => updateTrackText(track.id, e.target.value)} style={{ minHeight: 180, fontFamily: 'var(--font-display)', fontSize: 16 }} />
              ) : (
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 16, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                  {renderNarration(track.text)}
                </div>
              )}
            </div>
          ))}
        </>
      )}

      <VoicePickerModal open={showVoicePicker} onClose={() => setShowVoicePicker(false)} voices={voices} selectedId={voiceId} onSelect={setVoiceId} voiceSettings={voiceSettings} onVoiceSettingsChange={setVoiceSettings} />
      <PublishModal open={showPublish} onClose={() => setShowPublish(false)} tourId={tourId} tour={tour} />
      <GenerateTourModal open={showGenerateModal} onClose={() => setShowGenerateModal(false)} onAccept={async (newTour) => {
        updateTour({ ...tour, title: newTour.title, subtitle: newTour.subtitle, stops: newTour.stops });
        setShowGenerateModal(false);
      }} />
    </div>
  );
}

// ========================== STOP EDITOR ==========================

function StopEditor({ tourId, stop, idx, isFirst, isLast, onUpdate, onRemove, onMove, onPhotoChange, canEdit }) {
  const fileInputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [photoError, setPhotoError] = useState(null);

  const fetchWikiPhoto = async () => {
    if (!stop.name?.trim()) { setPhotoError('Add a stop name first.'); return; }
    setBusy(true); setPhotoError(null);
    try {
      // Fetch from Wikipedia client-side (no key needed, CORS-friendly)
      const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&format=json&list=search&srsearch=${encodeURIComponent(stop.name)}&srlimit=1&origin=*`;
      const sr = await fetch(searchUrl).then(r => r.json());
      const hit = sr.query?.search?.[0];
      if (!hit) throw new Error('No Wikipedia page found.');
      const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(hit.title)}`;
      const summary = await fetch(summaryUrl).then(r => r.json());
      const imageUrl = summary.originalimage?.source || summary.thumbnail?.source;
      if (!imageUrl) throw new Error('No image on Wikipedia page.');
      // Fetch image and convert to data URL, then upload to server
      const imgRes = await fetch(imageUrl);
      const blob = await imgRes.blob();
      const dataUrl = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = reject;
        r.readAsDataURL(blob);
      });
      await api('POST', `/api/files/photo-from-url/${tourId}/${stop.id}`, {
        dataUrl,
        attribution: `Photo: Wikipedia, "${hit.title}"`,
        sourceUrl: summary.content_urls?.desktop?.page,
      });
      onPhotoChange();
    } catch (e) { setPhotoError(e.message); }
    finally { setBusy(false); }
  };

  const uploadPhoto = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setBusy(true); setPhotoError(null);
    try {
      for (const file of files) {
        const fd = new FormData();
        fd.append('photo', file);
        await api('POST', `/api/files/photo/${tourId}/${stop.id}`, fd);
      }
      onPhotoChange();
    } catch (e) { setPhotoError(e.message); }
    finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const removePhoto = async (photoId) => {
    try { await api('DELETE', `/api/files/photo/${photoId}`); onPhotoChange(); }
    catch (e) { setPhotoError(e.message); }
  };

  const geocode = async () => {
    const q = `${stop.name} ${stop.location}`.trim();
    if (!q) { setPhotoError('Add a stop name or location first.'); return; }
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=1`);
      const data = await r.json();
      if (!Array.isArray(data) || data.length === 0) throw new Error('No location found.');
      onUpdate(stop.id, 'lat', parseFloat(data[0].lat));
      onUpdate(stop.id, 'lng', parseFloat(data[0].lon));
    } catch (e) { setPhotoError(e.message); }
  };

  const hasCoords = stop.lat != null && stop.lng != null;
  const photos = stop.photos || [];

  return (
    <div className="stop-card">
      <div className="stop-num">STOP {String(idx + 1).padStart(2, '0')}</div>
      {canEdit && (
        <div style={{ position: 'absolute', top: 12, right: 12, display: 'flex', gap: 4 }}>
          <button className="stop-remove" onClick={() => onMove(stop.id, -1)} disabled={isFirst} style={{ opacity: isFirst ? 0.3 : 1 }}>↑</button>
          <button className="stop-remove" onClick={() => onMove(stop.id, 1)} disabled={isLast} style={{ opacity: isLast ? 0.3 : 1 }}>↓</button>
          <button className="stop-remove" onClick={() => onRemove(stop.id)}><Icon name="trash" size={14} /></button>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1.5fr 0.8fr 1fr', gap: 16, marginBottom: 16 }}>
        <div>
          <label className="field-label">Name</label>
          <input className="input" value={stop.name} onChange={e => onUpdate(stop.id, 'name', e.target.value)} disabled={!canEdit} />
        </div>
        <div>
          <label className="field-label">Location</label>
          <input className="input" value={stop.location || ''} onChange={e => onUpdate(stop.id, 'location', e.target.value)} disabled={!canEdit} />
        </div>
        <div>
          <label className="field-label">Min</label>
          <input className="input" type="number" min={1} max={10} value={stop.duration} onChange={e => onUpdate(stop.id, 'duration', parseInt(e.target.value) || 1)} disabled={!canEdit} />
        </div>
        <div>
          <label className="field-label">Mood</label>
          <select className="select" value={stop.mood} onChange={e => onUpdate(stop.id, 'mood', e.target.value)} disabled={!canEdit}>
            {MOODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16, marginBottom: 16 }}>
        <div>
          <label className="field-label">Latitude</label>
          <input className="input" type="number" step="0.00001" value={stop.lat ?? ''} onChange={e => onUpdate(stop.id, 'lat', e.target.value === '' ? null : parseFloat(e.target.value))} disabled={!canEdit} />
        </div>
        <div>
          <label className="field-label">Longitude</label>
          <input className="input" type="number" step="0.00001" value={stop.lng ?? ''} onChange={e => onUpdate(stop.id, 'lng', e.target.value === '' ? null : parseFloat(e.target.value))} disabled={!canEdit} />
        </div>
        <div style={{ display: 'flex', alignItems: 'flex-end' }}>
          {canEdit && <button className="btn-ghost btn-sm" onClick={geocode}><Icon name="globe" size={11} /> Find coords</button>}
        </div>
      </div>

      <div style={{ marginBottom: 16 }}>
        <label className="field-label"><Icon name="image" size={10} /> Photos {photos.length > 0 && <span style={{ color: 'var(--terracotta)' }}>· {photos.length}</span>}</label>
        {photos.length === 0 ? (
          <div style={{ height: 100, background: 'var(--cream-dark)', border: '1px solid var(--line)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {busy ? <Icon name="refresh" className="spin" /> : <span className="muted italic">No photos yet</span>}
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', minHeight: 100 }}>
            {photos.map((p, i) => (
              <div key={p.id} style={{ position: 'relative', flex: '0 0 auto', width: 110, height: 100 }}>
                <img src={p.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', border: '1px solid var(--line)' }} />
                {canEdit && (
                  <button onClick={() => removePhoto(p.id)} className="btn-icon" style={{ position: 'absolute', top: 4, right: 4, background: 'rgba(245,239,227,0.95)', padding: 2 }}>
                    <Icon name="x" size={10} />
                  </button>
                )}
                {i === 0 && <div style={{ position: 'absolute', bottom: 0, left: 0, fontFamily: 'var(--font-mono)', fontSize: 9, color: 'var(--cream)', background: 'var(--terracotta)', padding: '2px 6px' }}>COVER</div>}
              </div>
            ))}
          </div>
        )}
        {canEdit && (
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            <button className="btn-ghost btn-sm" onClick={fetchWikiPhoto} disabled={busy} style={{ flex: 1 }}>
              <Icon name="globe" size={11} /> Wikipedia
            </button>
            <button className="btn-ghost btn-sm" onClick={() => fileInputRef.current?.click()} disabled={busy} style={{ flex: 1 }}>
              <Icon name="upload" size={11} /> Upload
            </button>
            <input ref={fileInputRef} type="file" accept="image/*" multiple onChange={uploadPhoto} style={{ display: 'none' }} />
          </div>
        )}
        {photoError && <div style={{ fontSize: 11, color: 'var(--error)', marginTop: 4 }}>⚠ {photoError}</div>}
      </div>

      <div>
        <label className="field-label">Notes for the narrator</label>
        <textarea className="textarea" value={stop.notes || ''} onChange={e => onUpdate(stop.id, 'notes', e.target.value)} disabled={!canEdit} />
      </div>
    </div>
  );
}

// ========================== VOICE PICKER ==========================

function VoicePickerModal({ open, onClose, voices, selectedId, onSelect, voiceSettings, onVoiceSettingsChange }) {
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 720 }}>
        <div className="modal-header">
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 26, margin: 0, fontWeight: 500 }}>Choose your narrator</h2>
          <button className="modal-close" onClick={onClose}><Icon name="x" size={20} /></button>
        </div>
        <div className="modal-body">
          {voices.length === 0 ? (
            <p className="muted italic">No voices available. Add your ElevenLabs API key in Settings.</p>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 10, marginBottom: 20 }}>
              {voices.map(v => (
                <div key={v.voice_id} className={`voice-card ${selectedId === v.voice_id ? 'selected' : ''}`} onClick={() => onSelect(v.voice_id)}>
                  <span className="voice-card-name">{v.name}</span>
                  <span className="voice-card-meta">{v.labels?.gender}{v.labels?.accent ? ` · ${v.labels.accent}` : ''}</span>
                </div>
              ))}
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {[
              { key: 'stability', label: 'Stability' },
              { key: 'similarity_boost', label: 'Similarity' },
              { key: 'style', label: 'Style' },
            ].map(s => (
              <div key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <label className="field-label" style={{ minWidth: 110, marginBottom: 0 }}>{s.label}</label>
                <input type="range" min={0} max={1} step={0.05} value={voiceSettings[s.key]}
                       onChange={e => onVoiceSettingsChange({ ...voiceSettings, [s.key]: parseFloat(e.target.value) })}
                       style={{ flex: 1 }} />
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, minWidth: 32 }}>{voiceSettings[s.key].toFixed(2)}</span>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 20 }}>
            <button className="btn-primary" onClick={onClose}>Done</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ========================== PUBLISH MODAL ==========================

function PublishModal({ open, onClose, tourId, tour }) {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const qrRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    api('GET', `/api/publish/${tourId}`).then(setStatus).catch(e => setError(e.message)).finally(() => setLoading(false));
  }, [open, tourId]);

  useEffect(() => {
    if (!status?.url || !qrRef.current || !window.QRCode) return;
    qrRef.current.innerHTML = '';
    new window.QRCode(qrRef.current, {
      text: status.url, width: 200, height: 200,
      colorDark: '#1A2B3C', colorLight: '#FBF7EE',
      correctLevel: window.QRCode.CorrectLevel.H,
    });
  }, [status?.url]);

  const publish = async () => {
    setLoading(true); setError(null);
    try {
      const r = await api('POST', `/api/publish/${tourId}`);
      setStatus({ ...status, published: true, slug: r.slug, url: r.url });
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  };

  const unpublish = async () => {
    if (!confirm('Unpublish this tour? Visitors will no longer be able to access it.')) return;
    setLoading(true); setError(null);
    try {
      await api('POST', `/api/publish/${tourId}/unpublish`);
      setStatus({ ...status, published: false });
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  };

  const copyUrl = () => {
    if (status?.url) {
      navigator.clipboard.writeText(status.url);
      alert('URL copied.');
    }
  };

  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 26, margin: 0, fontWeight: 500 }}>Publish</h2>
          <button className="modal-close" onClick={onClose}><Icon name="x" size={20} /></button>
        </div>
        <div className="modal-body">
          {loading && <div style={{ textAlign: 'center', padding: 24 }}><Icon name="refresh" className="spin" /></div>}
          {error && <div className="pill pill-error">⚠ {error}</div>}

          {!loading && status && (
            <>
              {status.published ? (
                <>
                  <div className="pill pill-success" style={{ marginBottom: 12 }}>● Published</div>
                  <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 22, margin: '0 0 4px' }}>{tour.title}</h3>
                  <p className="muted italic" style={{ fontSize: 14, marginTop: 0 }}>Live and accessible to anyone with the link.</p>

                  <div style={{ background: 'var(--paper)', border: '1px solid var(--line)', padding: 16, marginBottom: 16 }}>
                    <label className="field-label">Visitor URL</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input className="input" value={status.url} readOnly style={{ flex: 1, fontFamily: 'var(--font-mono)', fontSize: 13 }} />
                      <button className="btn-ghost btn-sm" onClick={copyUrl}><Icon name="copy" size={11} /></button>
                      <a className="btn-ghost btn-sm" href={status.url} target="_blank" rel="noopener noreferrer"><Icon name="external" size={11} /></a>
                    </div>
                  </div>

                  <div style={{ textAlign: 'center', padding: 16, background: 'var(--paper)', border: '1px solid var(--line)', marginBottom: 16 }}>
                    <div ref={qrRef}></div>
                    <p className="muted italic" style={{ fontSize: 12, marginTop: 8 }}>Scan to open the tour</p>
                  </div>

                  <div className="muted" style={{ fontSize: 12, marginBottom: 16 }}>
                    Views: {status.viewCount || 0} · Published {new Date(status.publishedAt).toLocaleDateString()}
                  </div>

                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    <button className="btn-ghost" onClick={unpublish}>Unpublish</button>
                  </div>
                </>
              ) : (
                <>
                  <p className="muted italic" style={{ marginTop: 0 }}>
                    Publishing makes this tour available at a public URL on your server. Visitors can scan a QR code or visit the link directly — no accounts needed.
                  </p>
                  <button className="btn-primary" onClick={publish} disabled={loading}>
                    <Icon name="globe" size={16} /> Publish tour
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ========================== GENERATE TOUR FROM DESCRIPTION ==========================

function GenerateTourModal({ open, onClose, onAccept }) {
  const [mode, setMode] = useState('description');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [stage, setStage] = useState('input');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState(null);
  const [draft, setDraft] = useState(null);

  if (!open) return null;

  const reset = () => { setStage('input'); setError(null); setDraft(null); };
  const handleClose = () => { reset(); onClose(); };

  const generate = async () => {
    setError(null);
    let sourceText = '';
    try {
      if (mode === 'url') {
        if (!url.trim()) throw new Error('Enter a URL.');
        setStage('fetching'); setProgress('Fetching the page...');
        const r = await api('POST', '/api/ai/fetch-url', { url: url.trim() });
        sourceText = r.text;
        if (!sourceText || sourceText.length < 50) throw new Error('Page returned almost no text.');
      } else {
        if (description.trim().length < 30) throw new Error('Write at least a sentence about the tour.');
        sourceText = description.trim();
      }

      setStage('thinking'); setProgress('Drafting itinerary...');
      const prompt = `You are an expert at designing audio guide tour itineraries.

Read the source material and produce a structured tour as a single JSON object — no preamble, no markdown.

{
  "title": "Short evocative title",
  "subtitle": "One-line description",
  "stops": [
    {
      "name": "Place name",
      "location": "City, region",
      "duration": 4,
      "mood": "reverent|scholarly|majestic|mystical|melancholic|playful|dramatic",
      "notes": "Rich notes for the narrator: history, what to point out, the story. 100-300 words.",
      "lat": 41.0,
      "lng": 44.6
    }
  ]
}

Rules:
- Identify all stops in the source. Don't invent stops.
- duration is 1-10 minutes (default 4).
- mood: best fit from list (default reverent).
- Include lat/lng only if confident.
- Order stops in natural visiting sequence.

Source:
"""
${sourceText}
"""

Return only the JSON.`;
      const claudeRes = await api('POST', '/api/ai/claude', { prompt, maxTokens: 3000 });
      const m = claudeRes.text.match(/\{[\s\S]*\}/);
      if (!m) throw new Error('Claude did not return JSON.');
      const parsed = JSON.parse(m[0]);
      if (!parsed.title || !Array.isArray(parsed.stops)) throw new Error('Invalid structure.');

      const stops = parsed.stops.map((s, i) => ({
        id: i + 1, name: s.name || `Stop ${i + 1}`, location: s.location || '',
        duration: typeof s.duration === 'number' ? Math.min(10, Math.max(1, s.duration)) : 4,
        mood: MOODS.find(m => m.value === s.mood) ? s.mood : 'reverent',
        notes: s.notes || '',
        lat: typeof s.lat === 'number' ? s.lat : null,
        lng: typeof s.lng === 'number' ? s.lng : null,
        photos: [],
      }));
      setDraft({ title: parsed.title, subtitle: parsed.subtitle || '', stops });
      setStage('preview');
    } catch (e) {
      setError(e.message); setStage('error');
    }
  };

  return (
    <div className="modal-backdrop" onClick={handleClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 700 }}>
        <div className="modal-header">
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 26, margin: 0, fontWeight: 500 }}>
            <Icon name="sparkles" size={16} /> Generate tour
          </h2>
          <button className="modal-close" onClick={handleClose}><Icon name="x" size={20} /></button>
        </div>
        <div className="modal-body">

          {stage === 'input' && (
            <>
              <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid var(--line)', marginBottom: 20 }}>
                <button className={`tab ${mode === 'description' ? 'active' : ''}`} onClick={() => setMode('description')}>Description</button>
                <button className={`tab ${mode === 'url' ? 'active' : ''}`} onClick={() => setMode('url')}>Reference URL</button>
              </div>

              {mode === 'description' ? (
                <textarea className="textarea" value={description} onChange={e => setDescription(e.target.value)}
                          placeholder="Describe your tour. List the stops with any details you know..." style={{ minHeight: 200 }} />
              ) : (
                <input className="input" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://example.com/tours/..." />
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 20 }}>
                <button className="btn-ghost" onClick={handleClose}>Cancel</button>
                <button className="btn-primary" onClick={generate}><Icon name="sparkles" size={14} /> Generate</button>
              </div>
            </>
          )}

          {(stage === 'fetching' || stage === 'thinking') && (
            <div style={{ textAlign: 'center', padding: 32 }}>
              <Icon name="refresh" size={24} className="spin" style={{ color: 'var(--terracotta)' }} />
              <p style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontStyle: 'italic', marginTop: 12 }} className="pulse">{progress}</p>
            </div>
          )}

          {stage === 'error' && (
            <div style={{ padding: 16 }}>
              <p style={{ color: 'var(--error)' }}>⚠ {error}</p>
              <button className="btn-primary btn-sm" onClick={reset}>Try again</button>
            </div>
          )}

          {stage === 'preview' && draft && (
            <>
              <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 26, margin: '0 0 4px' }}>{draft.title}</h3>
              <p style={{ fontStyle: 'italic', color: 'var(--ink-soft)', margin: '0 0 16px' }}>{draft.subtitle}</p>
              <div style={{ maxHeight: 280, overflowY: 'auto', borderTop: '1px solid var(--line)', paddingTop: 12 }}>
                {draft.stops.map((s, i) => (
                  <div key={s.id} style={{ paddingBottom: 10, marginBottom: 10, borderBottom: '1px dotted var(--line-soft)' }}>
                    <div style={{ fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 500 }}>
                      <span style={{ color: 'var(--terracotta)', fontFamily: 'var(--font-mono)', fontSize: 11, marginRight: 6 }}>{String(i+1).padStart(2, '0')}</span>
                      {s.name}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--ink-soft)', marginTop: 4 }}>{s.notes.slice(0, 180)}{s.notes.length > 180 ? '…' : ''}</div>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
                <button className="btn-ghost" onClick={reset}>Try different prompt</button>
                <button className="btn-primary" onClick={() => onAccept(draft)}><Icon name="check" size={14} /> Use this</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ========================== ROOT APP ==========================

function App() {
  const [user, setUser] = useState(undefined);  // undefined = loading, null = logged out, object = logged in
  const [tourId, setTourId] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const loadMe = useCallback(async () => {
    try { const { user } = await api('GET', '/api/auth/me'); setUser(user); }
    catch { setUser(null); }
  }, []);

  useEffect(() => { loadMe(); }, [loadMe]);

  const logout = async () => {
    await api('POST', '/api/auth/logout');
    setUser(null);
    setTourId(null);
  };

  if (user === undefined) {
    return <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="refresh" className="spin" /></div>;
  }
  if (user === null) {
    return <AuthScreen onLogin={loadMe} />;
  }

  return (
    <>
      <header style={{ borderBottom: '1px solid var(--line)', padding: '20px 32px', display: 'flex', alignItems: 'center', gap: 16 }}>
        <Icon name="headphones" size={20} style={{ color: 'var(--terracotta)' }} />
        <span style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 500 }}>The Audio Atlas</span>
        <span className="muted" style={{ fontFamily: 'var(--font-mono)', fontSize: 11, letterSpacing: '0.1em' }}>TOUR STUDIO</span>
        <span style={{ flex: 1 }} />
        <span className="muted" style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>{user.email}</span>
        <button className="btn-ghost btn-sm" onClick={() => setShowSettings(true)}><Icon name="settings" size={12} /></button>
        <button className="btn-ghost btn-sm" onClick={logout}><Icon name="logout" size={12} /></button>
      </header>

      <main style={{ padding: '32px', maxWidth: 1100, margin: '0 auto' }}>
        {tourId
          ? <TourEditor tourId={tourId} user={user} onBack={() => { setTourId(null); setRefreshKey(k => k + 1); }} onUserUpdate={loadMe} />
          : <TourList onOpen={setTourId} refreshKey={refreshKey} />}
      </main>

      <SettingsModal open={showSettings} onClose={() => setShowSettings(false)} user={user} onUpdate={loadMe} />
    </>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
