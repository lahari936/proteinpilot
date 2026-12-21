import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

let onLog = () => {};

async function api(path, body) {
  const res = await fetch(path, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (data._log?.length) onLog(data._log);
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function saved() {
  try { return JSON.parse(localStorage.getItem('pp-profile')); } catch { return null; }
}

const Badge = ({ level }) => <span className={`badge ${level}`}>{level} confidence</span>;

const Estimate = ({ e }) => (
  <div className="est" title={e.reasoning}>
    <b>{e.protein_min_g}–{e.protein_max_g}g protein</b>
    <span>{e.calories_min}–{e.calories_max} kcal</span>
    <Badge level={e.confidence} />
    <small>{e.source === 'llm' ? 'AI estimate' : 'table estimate'}</small>
  </div>
);

function Ring({ value, max, label }) {
  const r = 70, c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 180 180" className="ring" role="img" aria-label={`${value} of ${max} ${label}`}>
      <circle cx="90" cy="90" r={r} className="track" />
      <circle cx="90" cy="90" r={r} className="fill" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, value / max))} transform="rotate(-90 90 90)" />
      <text x="90" y="88" className="big">{value}g</text>
      <text x="90" y="112">of {max}g {label}</text>
    </svg>
  );
}

function Onboarding({ initial, onSave }) {
  const [p, set] = useState(initial);
  const field = (k) => ({ value: p[k], onChange: (e) => set({ ...p, [k]: e.target.value }) });
  return (
    <form className="card onboard" onSubmit={(e) => { e.preventDefault(); onSave(p); }}>
      <h2>Set your daily goal</h2>
      <p>Prefilled with a demo student. Change anything.</p>
      <label>Height (cm)<input type="number" min="100" max="250" required {...field('height')} /></label>
      <label>Weight (kg)<input type="number" min="30" max="250" required {...field('weight')} /></label>
      <label>Goal<select {...field('goal')}><option value="lean">Lean</option><option value="maintain">Maintain</option><option value="bulk">Bulk</option></select></label>
      <label>Diet<select {...field('diet')}><option value="veg">Veg</option><option value="egg">Egg</option><option value="non-veg">Non-veg</option></select></label>
      <label>Daily food budget (₹)<input type="number" min="50" max="10000" required {...field('budget')} /></label>
      <button>Compute my targets</button>
    </form>
  );
}

function Week({ days }) {
  const top = Math.max(1, ...days.map((d) => d.hitRate));
  return (
    <section className="card" id="week">
      <h2>This week</h2>
      <div className="chart">
        {days.map((d) => (
          <div key={d.date} className="col">
            <span>{Math.round(d.hitRate * 100)}%</span>
            <div className="barbox"><div className={`bar ${d.hitRate >= 0.9 ? 'hit' : ''}`} style={{ height: `${(d.hitRate / top) * 100}%` }} /></div>
            <b>{new Date(`${d.date}T12:00`).toLocaleDateString('en-IN', { weekday: 'short' })}</b>
            <small>{d.rupeesPerG === null ? '—' : `₹${d.rupeesPerG}/g`}</small>
          </div>
        ))}
      </div>
      <p className="muted">Bar: protein goal hit-rate. Below: rupees spent per gram of protein. Counts Swiggy food orders only.</p>
    </section>
  );
}

function Confirm({ pick, onClose }) {
  const [state, set] = useState({ busy: true });
  useEffect(() => {
    api('/api/cart', pick).then((d) => set(d), (e) => set({ error: e.message }));
  }, [pick]);
  const place = async () => {
    set((s) => ({ ...s, busy: true }));
    try {
      const placed = await api('/api/order', { confirm: true });
      set((s) => ({ ...s, busy: false, placed }));
    } catch (e) { set((s) => ({ ...s, busy: false, error: e.message })); }
  };
  const { cart, placed, error, busy, live, address } = state;
  return (
    <div className="overlay">
      <div className="card modal" role="dialog" aria-modal="true" aria-label="Order summary">
        <h2>{placed ? 'Order placed (mock)' : 'Confirm your order'}</h2>
        {busy && <p>Working…</p>}
        {error && <p className="error">{error}</p>}
        {cart && (
          <>
            <p><b>{cart.restaurant?.name}</b><br /><small>Deliver to: {address}</small></p>
            {cart.items.map((i) => <div className="row" key={i.menu_item_id}><span>{i.quantity} × {i.name}</span><span>₹{i.total}</span></div>)}
            <div className="row muted"><span>Delivery + taxes</span><span>₹{cart.pricing.to_pay - cart.pricing.item_total}</span></div>
            <div className="row total"><span>To pay (cash)</span><span>₹{cart.pricing.to_pay}</span></div>
          </>
        )}
        {placed && <p className="ok">{placed.orderId} · {placed.status} · arrives in {placed.estimatedDelivery}. No real order was made.</p>}
        {cart && !placed && live && <p className="ok">Cart is ready in your Swiggy account. ProteinPilot never places live orders: review and pay in the Swiggy app.</p>}
        <div className="actions">
          {cart && !placed && !live && <button onClick={place} disabled={busy}>Yes, place mock order</button>}
          <button className="ghost" onClick={onClose}>{placed || live ? 'Done' : 'Cancel'}</button>
        </div>
      </div>
    </div>
  );
}

function Activity({ log }) {
  return (
    <aside>
      <h2>MCP activity</h2>
      {!log.length && <p>No calls yet.</p>}
      {[...log].reverse().map((l) => (
        <div key={l.id} className={`call ${l.ok ? '' : 'fail'}`}>
          <div><b>{l.tool}</b><em className={l.mode}>{l.mode.toUpperCase()}</em></div>
          <code>{typeof l.input === 'string' ? l.input : JSON.stringify(l.input)}</code>
          <span>{l.result}</span>
        </div>
      ))}
    </aside>
  );
}

function App() {
  const [status, setStatus] = useState(null);
  const [profile, setProfile] = useState(saved);
  const [data, setData] = useState(null);
  const [sugg, setSugg] = useState(null);
  const [pick, setPick] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [log, setLog] = useState([]);

  useEffect(() => {
    onLog = (rows) => setLog((l) => [...l, ...rows.map((r, i) => ({ ...r, id: `${l.length}-${i}` }))].slice(-200));
    api('/api/status').then(setStatus, (e) => setError(e.message));
  }, []);

  const run = async (label, fn) => {
    setBusy(label); setError('');
    try { await fn(); } catch (e) { setError(e.message); }
    setBusy('');
  };
  const load = (p) => run('Reading your Swiggy orders and estimating macros…', async () => setData(await api('/api/dashboard', p)));
  useEffect(() => { if (profile) load(profile); }, [profile]);

  const save = (p) => {
    localStorage.setItem('pp-profile', JSON.stringify(p));
    setData(null); setSugg(null); setProfile({ ...p });
  };
  const suggest = () => run('Searching menus and ranking protein per rupee…', async () => setSugg(await api('/api/suggest', { ...profile, spent: data.today.spent })));
  const reorder = (o) => setPick({ restaurantId: o.restaurantId, restaurant: o.restaurant, items: o.items.map((i) => ({ id: i.id, quantity: i.quantity })) });

  return (
    <>
      <header>
        <h1>Protein<span>Pilot</span></h1>
        {data && <nav><a href="#today">Today</a><a href="#orders">Orders</a><a href="#suggest">Suggestions</a><a href="#week">Week</a></nav>}
        <div className="head-right">
          {status && (status.live ? <span className="pill live">Swiggy MCP: live</span> : status.hosted ? <span className="pill">Hosted demo · mock Swiggy data</span> : <a className="pill" href="/auth/swiggy/login">Mock data · Connect Swiggy</a>)}
          {profile && <button className="ghost" onClick={() => setProfile(null)}>Edit goal</button>}
        </div>
      </header>
      <div className="layout">
        <main>
          {error && <p className="error card">{error}</p>}
          {busy && <p className="card">{busy}</p>}
          {!profile && status && <Onboarding initial={saved() || status.persona} onSave={save} />}
          {profile && data && (
            <>
              <section className="card hero" id="today">
                <Ring value={data.today.protein} max={data.goal.protein_g} label="protein" />
                <div>
                  <h2>{data.today.gap ? `You're ~${data.today.gap}g protein short today` : 'Protein goal reached today'}</h2>
                  <p>Eaten so far: {data.today.proteinMin}–{data.today.proteinMax}g protein, about {data.today.calories} of {data.goal.calories} kcal.</p>
                  <p>Spent ₹{data.today.spent} of ₹{profile.budget} today.</p>
                  <p className="muted">Delivering to: {data.address}</p>
                  <button onClick={suggest} disabled={Boolean(busy)}>Close the gap</button>
                </div>
              </section>
              {data.llmError && <p className="note">AI estimator unavailable, showing local nutrition table values.</p>}

              <section id="suggest">
                {sugg && <h2>Top picks within ₹{sugg.budget}</h2>}
                {sugg && !sugg.suggestions.length && <p className="card">Nothing fits your diet and remaining budget.</p>}
                <div className="grid three">
                  {sugg?.suggestions.map((s, n) => (
                    <article className="card pick" key={`${s.restaurantId}:${s.id}`}>
                      <span className="rank">#{n + 1}</span>
                      <h3>{s.name}</h3>
                      <p className="muted">{s.restaurant} · ₹{s.price}</p>
                      <Estimate e={s.estimate} />
                      <p>{s.reason}</p>
                      <button onClick={() => setPick({ restaurantId: s.restaurantId, restaurant: s.restaurant, items: [{ id: s.id, quantity: 1 }] })}>Order this</button>
                    </article>
                  ))}
                </div>
              </section>

              <section id="orders">
                <h2>Recent orders</h2>
                <div className="grid two">
                  {data.orders.map((o) => (
                    <article className="card" key={o.id}>
                      <div className="row"><h3>{o.restaurant}</h3><span>₹{o.total}</span></div>
                      <p className="muted">{new Date(o.time).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</p>
                      {o.items.map((i) => <div className="item" key={i.id + i.variant}><p>{i.quantity} × {i.name} {i.variant}</p><Estimate e={i.estimate} /></div>)}
                      <button className="ghost" onClick={() => reorder(o)}>Reorder</button>
                    </article>
                  ))}
                </div>
              </section>
              <Week days={data.week} />
            </>
          )}
        </main>
        <Activity log={log} />
      </div>
      <footer>Estimates, not medical advice.</footer>
      {pick && <Confirm pick={pick} onClose={() => setPick(null)} />}
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
