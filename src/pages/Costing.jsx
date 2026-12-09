/* =========================================================================
   Costing.jsx — free supplement costing tool (ingredientz.co/costing)
   ---------------------------------------------------------------------------
   Flow:
     0. Visitor gives name + company → costing_start() saves a row in
        costing_sessions (Enquiry CRM DB) straight away, tagged "Costing Tool".
     1. Formula: scan a label (extract-label Edge Function — called, never
        modified) or type ingredients. Prices are the customer's own and are
        NEVER sent to us.
     2. Batch + raw-material safety margin (0/5/10/15/20/custom %).
     3. Packaging, labour, testing, overhead, margin.
     Results show free, with a disclaimer.
     Download PDF / Get Ingredientz quote → full details form (email, phone,
     country required). Quote creates ONE enquiry, source "Costing Tool".
   Deps: src/lib/supabase.js; DB functions costing_start / costing_save.
   ========================================================================= */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

const EDGE = 'https://eytoryygkxjslfvsqanl.supabase.co/functions/v1/extract-label';
const COUNTRIES = ['United States', 'Canada', 'United Kingdom', 'Germany', 'France', 'Spain', 'Italy', 'Netherlands', 'India', 'UAE', 'Australia', 'Other'];
const ROLES = ['Owner / CEO', 'Procurement', 'R&D / Formulation', 'Operations', 'Finance', 'Other'];
const FORMS = { cap: 'Capsule', soft: 'Softgel', tab: 'Tablet', gum: 'Gummy', pow: 'Powder / scoop' };
const UNIT_LBL = { cap: 'Empty capsule, $ each', soft: 'Softgel shell, $ each', tab: 'Tablet coating, $ each', gum: 'Gummy base (pectin/gelatin, sugar, flavour), $ per gummy', pow: 'Scoop, $ per bottle' };
const UNIT_WORD = { cap: 'capsules', soft: 'softgels', tab: 'tablets', gum: 'gummies' };
const DEFAULT_ROWS = [{ n: '', mg: '', p: '' }, { n: '', mg: '', p: '' }, { n: '', mg: '', p: '' }];

export default function Costing() {
  const [who, setWho] = useState(null);                 // {name, company}
  const [sid, setSid] = useState(null);                 // costing_sessions.id
  const [start, setStart] = useState({ name: '', company: '' });
  const [rows, setRows] = useState(DEFAULT_ROWS);
  const [meta, setMeta] = useState({ product_name: '', scanned: false });
  const [set, setSet] = useState({ form: 'cap', ups: 2, spb: 30, bpb: 5000, unit: 0.012, bottle: 0.32, label: 0.08, carton: 0.05, labour: 0.25, test: 850, ovh: 12, mgn: 40 });
  const [margin, setMargin] = useState(10);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [contact, setContact] = useState(null);         // full details once given
  const [gate, setGate] = useState(null);               // 'pdf' | 'quote' | null
  const [form, setForm] = useState({ email: '', phone: '', country: '', role: '' });
  const [enquiryRef, setEnquiryRef] = useState('');
  const fileRef = useRef();
  const navigate = useNavigate();

  // ── maths ─────────────────────────────────────────────────────────────────
  const r = useMemo(() => {
    const servings = num(set.spb) * num(set.bpb), f = 1 + num(margin) / 100;
    const lines = rows.map(x => { const kg = num(x.mg) * servings / 1e6 * f; return { ...x, kg, cost: kg * num(x.p) }; });
    const rm = lines.reduce((a, x) => a + x.cost, 0), kg = lines.reduce((a, x) => a + x.kg, 0);
    const units = set.form === 'pow' ? 1 : num(set.ups) * num(set.spb);
    const rmB = num(set.bpb) ? rm / num(set.bpb) : 0;
    const pack = units * num(set.unit) + num(set.bottle) + num(set.label) + num(set.carton);
    const lab = num(set.labour) + (num(set.bpb) ? num(set.test) / num(set.bpb) : 0);
    const sub = rmB + pack + lab, ovh = sub * num(set.ovh) / 100, tot = sub + ovh;
    const sell = num(set.mgn) < 100 ? tot / (1 - num(set.mgn) / 100) : 0;
    return { lines, kg, units, rmB, pack, lab, ovh, tot, sell, perServ: num(set.spb) ? tot / num(set.spb) : 0, batch: tot * num(set.bpb) };
  }, [rows, set, margin]);

  // ── save formula (names, mg, kg only — never prices) a moment after edits ──
  useEffect(() => {
    if (!sid) return;
    const t = setTimeout(() => save({}), 2500);
    return () => clearTimeout(t);
  }, [sid, rows, set, margin]); // eslint-disable-line react-hooks/exhaustive-deps

  function payload(extra) {
    return {
      product_name: meta.product_name, dosage_form: FORMS[set.form],
      servings_per_bottle: num(set.spb), units_per_serving: num(set.ups), bottles_per_batch: num(set.bpb),
      safety_margin_pct: num(margin), label_scanned: meta.scanned,
      formula: r.lines.filter(x => x.n.trim()).map(x => ({ name: x.n.trim(), mg_per_serving: num(x.mg), order_kg: rnd(x.kg) })),
      ...extra,
    };
  }
  async function save(extra) {
    if (!sid) return;
    try { await supabase.rpc('costing_save', { p_id: sid, p: payload(extra) }); } catch (e) { /* best effort */ }
  }

  async function begin(e) {
    e.preventDefault();
    const name = start.name.trim(), company = start.company.trim();
    if (!name || !company) return;
    setWho({ name, company });
    if (!sid) {
      try {
        const { data, error } = await supabase.rpc('costing_start', { p_name: name, p_company: company });
        if (!error) setSid(data);
      } catch (e2) { /* tool still works if saving fails */ }
    } else save({ contact_name: name, company });
  }

  // ── label scan (reuses the website's extract-label function) ──────────────
  async function scan(file) {
    if (!file) return;
    setErr(''); setBusy('Reading your label…');
    try {
      const b64 = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = () => rej(new Error('Could not read the file')); fr.readAsDataURL(file); });
      const media = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
      const resp = await fetch(EDGE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file_base64: b64, media_type: media }) });
      const data = await resp.json();
      if (!data.ok) throw new Error(data.error || 'Could not read this label. Try a clearer photo or a PDF.');
      if (!data.ingredients?.length) throw new Error('No ingredients found on this label. Try a clearer image.');
      setRows(data.ingredients.map(i => ({ n: i.ingredient || '', mg: i.mg_per_unit ?? '', p: '' })));
      const df = String(data.dosage_form || '').toLowerCase();
      const form = df.includes('gumm') ? 'gum' : df.includes('soft') ? 'soft' : df.includes('tab') ? 'tab' : df.includes('powder') || df.includes('scoop') ? 'pow' : df.includes('cap') ? 'cap' : set.form;
      const per = parseInt(String(data.serving_size || '').match(/\d+/)?.[0] || '', 10);
      setSet(s => ({ ...s, form, ups: per > 0 && per < 20 ? per : s.ups }));
      setMeta({ product_name: data.product_name || '', scanned: true });
    } catch (e) { setErr(e.message || String(e)); }
    setBusy('');
  }

  // ── gated actions ─────────────────────────────────────────────────────────
  function need(kind) { if (contact) run(kind, contact); else setGate(kind); }
  async function submitGate(e) {
    e.preventDefault();
    const c = { ...form, name: who.name, company: who.company };
    setContact(c); const kind = gate; setGate(null);
    await save({ email: c.email, phone: c.phone, country: c.country, role: c.role });
    run(kind, c);
  }
  async function run(kind, c) {
    if (kind === 'pdf') { await save({ pdf: true }); setTimeout(() => window.print(), 50); return; }
    if (kind === 'quote') {
      const products = r.lines.filter(x => x.n.trim() && x.kg > 0).map(x => ({ name: x.n.trim(), qty: String(rnd(x.kg)), unit: 'kg' }));
      if (!products.length) { setErr('Add at least one ingredient with an amount before asking for a quote.'); return; }
      setBusy('Sending your request…'); setErr('');
      try {
        const { data, error } = await supabase.from('enquiries').insert({
          customer_name: c.company, contact_person: c.name, email: c.email, customer_email: c.email,
          phone: c.phone || null, country: c.country || null, products, source: 'Costing Tool',
          stage: 'New Enquiry', priority: 'Medium', enquiry_date: localDate(),
          notes: `Costing Tool · ${meta.product_name || 'formula'} (${FORMS[set.form]}) · ${num(set.bpb).toLocaleString()} bottles × ${num(set.spb)} servings · ${num(margin)}% RM safety margin${c.role ? ' · ' + c.role : ''}`,
        }).select('id, quarter_ref').single();
        if (error) throw error;
        setEnquiryRef(data?.quarter_ref ? `ENQ-${data.id} · ${data.quarter_ref}` : `ENQ-${data.id}`);
        await save({ enquiry_id: data.id });
      } catch (e) { setErr('Could not send your request. Please try again or email sales@ingredientz.co.'); }
      setBusy('');
    }
  }

  const editRow = (i, k, v) => setRows(rs => rs.map((x, j) => j === i ? { ...x, [k]: v } : x));
  const upd = k => e => setSet(s => ({ ...s, [k]: k === 'form' ? e.target.value : e.target.value }));
  const parts = [['Raw materials', r.rmB, '#0EA5A0'], ['Packaging', r.pack, '#7fb2e5'], ['Labour & testing', r.lab, '#C9A84C'], ['Overhead', r.ovh, '#8a97ab']];

  return (
    <div className="cz">
      <style>{CSS}</style>

      <header className="cz-top no-print">
        <div className="cz-in">
          <span className="cz-pill">NEW · FREE TOOL</span>
          <h1>What does your supplement <em>really cost</em> to make?</h1>
          <p>Scan a label or type your formula, add the prices you pay, and get raw-material order quantities, full product cost and a selling price.</p>
        </div>
      </header>

      <main className="cz-wrap no-print">
        <div>
          <section className="cz-card cz-start">
            {!who ? (
              <form onSubmit={begin}>
                <h2>Let's start</h2>
                <p className="cz-sub">Tell us who's costing today — that's all we need to begin.</p>
                <div className="cz-srow">
                  <label className="cz-f">Your name *<input required value={start.name} onChange={e => setStart(s => ({ ...s, name: e.target.value }))} autoComplete="name" /></label>
                  <label className="cz-f">Company *<input required value={start.company} onChange={e => setStart(s => ({ ...s, company: e.target.value }))} autoComplete="organization" /></label>
                  <button className="cz-btn pri" type="submit">Start costing →</button>
                </div>
              </form>
            ) : (
              <div className="cz-done"><span>Costing for {who.name}, {who.company}</span><button className="cz-btn sm" onClick={() => setWho(null)}>Edit</button></div>
            )}
          </section>

          <div className={who ? '' : 'cz-off'} aria-disabled={!who}>
            <section className="cz-card">
              <h2><span className="cz-step">1</span>Your formula</h2>
              <p className="cz-sub">Upload a label photo and we read the ingredients, or type them in. Prices are what <em>you</em> pay — they stay on your screen and are never sent to us.</p>
              <div className="cz-drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); scan(e.dataTransfer.files[0]); }}>
                <div><b>Scan a product label</b><span>JPG, PNG or PDF of the Supplement Facts panel</span></div>
                <button className="cz-btn" onClick={() => fileRef.current.click()} disabled={!!busy}>{busy || 'Upload label'}</button>
                <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden onChange={e => { scan(e.target.files[0]); e.target.value = ''; }} />
              </div>
              {meta.product_name && <p className="cz-sub" style={{ marginTop: 10 }}>Read from label: <b>{meta.product_name}</b> — check every value before you rely on it.</p>}
              {err && <div className="cz-err">{err}</div>}
              <table className="cz-t">
                <thead><tr><th>Ingredient</th><th className="r">mg / serving</th><th className="r">Your price $/kg</th><th className="r">Order kg</th><th className="r">Batch cost</th><th></th></tr></thead>
                <tbody>{r.lines.map((x, i) => (
                  <tr key={i}>
                    <td data-l="Ingredient"><input value={x.n} onChange={e => editRow(i, 'n', e.target.value)} placeholder="e.g. Turmeric extract 95%" aria-label="Ingredient" /></td>
                    <td data-l="mg / serving" className="r"><input type="number" min="0" value={x.mg} onChange={e => editRow(i, 'mg', e.target.value)} aria-label="mg per serving" /></td>
                    <td data-l="Your price $/kg" className="r"><input type="number" min="0" step="0.1" value={x.p} onChange={e => editRow(i, 'p', e.target.value)} aria-label="Your price per kg" /></td>
                    <td data-l="Order kg" className="r num">{fmt(x.kg, 2)}</td>
                    <td data-l="Batch cost" className="r num">{money(x.cost, 0)}</td>
                    <td><button className="cz-del" onClick={() => setRows(rs => rs.filter((_, j) => j !== i))} aria-label="Remove">×</button></td>
                  </tr>))}
                </tbody>
              </table>
              <div className="cz-row"><button className="cz-btn sm" onClick={() => setRows(rs => [...rs, { n: '', mg: '', p: '' }])}>+ Add ingredient</button></div>
            </section>

            <section className="cz-card">
              <h2><span className="cz-step">2</span>Batch and safety margin</h2>
              <p className="cz-sub">The safety margin adds extra raw material to cover process loss, overage and testing.</p>
              <div className="cz-grid">
                <label className="cz-f">Dosage form<select value={set.form} onChange={upd('form')}>{Object.entries(FORMS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                <label className="cz-f">Units per serving<input type="number" min="1" value={set.ups} onChange={upd('ups')} /></label>
                <label className="cz-f">Servings per bottle<input type="number" min="1" value={set.spb} onChange={upd('spb')} /></label>
                <label className="cz-f">Bottles in batch<input type="number" min="1" step="100" value={set.bpb} onChange={upd('bpb')} /></label>
              </div>
              <div className="cz-ml">Raw-material safety margin</div>
              <div className="cz-chips">
                {[0, 5, 10, 15, 20].map(m => <button key={m} className={'cz-chip' + (margin === m && custom === '' ? ' on' : '')} onClick={() => { setMargin(m); setCustom(''); }}>{m}%</button>)}
                <input className="cz-cust" type="number" min="0" max="100" placeholder="Other %" value={custom} onChange={e => { setCustom(e.target.value); setMargin(num(e.target.value)); }} aria-label="Other safety margin %" />
              </div>
            </section>

            <section className="cz-card">
              <h2><span className="cz-step">3</span>Packaging, labour and margin</h2>
              <p className="cz-sub">All per bottle unless marked. Sample values are filled in — replace them with yours, or set any to zero.</p>
              <div className="cz-grid">
                <label className="cz-f">{UNIT_LBL[set.form]}<input type="number" min="0" step="0.001" value={set.unit} onChange={upd('unit')} /></label>
                <label className="cz-f">Bottle + cap, $<input type="number" min="0" step="0.01" value={set.bottle} onChange={upd('bottle')} /></label>
                <label className="cz-f">Label, $<input type="number" min="0" step="0.01" value={set.label} onChange={upd('label')} /></label>
                <label className="cz-f">Carton / shrink, $<input type="number" min="0" step="0.01" value={set.carton} onChange={upd('carton')} /></label>
                <label className="cz-f">Labour + filling, $<input type="number" min="0" step="0.01" value={set.labour} onChange={upd('labour')} /></label>
                <label className="cz-f">Testing per batch, $<input type="number" min="0" step="10" value={set.test} onChange={upd('test')} /></label>
                <label className="cz-f">Overhead, % of cost<input type="number" min="0" value={set.ovh} onChange={upd('ovh')} /></label>
                <label className="cz-f">Your margin, % of price<input type="number" min="0" max="95" value={set.mgn} onChange={upd('mgn')} /></label>
              </div>
            </section>
          </div>
        </div>

        <aside>
          <div className="cz-res" aria-live="polite">
            <div className="k">Total cost per bottle</div>
            <div className="cz-big num">{money(r.tot)}</div>
            <div className="k">{set.form === 'pow' ? `${num(set.spb)} servings per bottle` : `${r.units} ${UNIT_WORD[set.form]} per bottle`} · {num(margin)}% RM safety margin</div>
            <div className="cz-tri">
              <div><span className="k">Per serving</span><b className="num">{money(r.perServ, 3)}</b></div>
              <div><span className="k">Per batch</span><b className="num">{money(r.batch, 0)}</b></div>
              <div><span className="k">RM to order</span><b className="num">{fmt(r.kg, 1)} kg</b></div>
            </div>
            <div className="k">Where the money goes, per bottle</div>
            <div className="cz-bar">{parts.map(p => <i key={p[0]} style={{ width: `${r.tot ? p[1] / r.tot * 100 : 0}%`, background: p[2] }} />)}</div>
            <div className="cz-leg">{parts.map(p => <div key={p[0]}><span><s style={{ background: p[2] }} />{p[0]}</span><span className="num">{money(p[1])}</span></div>)}</div>
            <div className="cz-sell"><span>Selling price at {num(set.mgn)}% margin</span><b className="num">{money(r.sell)}</b></div>
            <p className="cz-disc">This costing is calculated only from the data you entered. Please check that nothing is missed — for example freight, duties, shipping, wastage, certification or storage costs — before using it for pricing.</p>
            {enquiryRef ? (
              <div className="cz-ok">Request received — {enquiryRef}. Our sourcing team will send Ingredientz prices to {contact?.email}.</div>
            ) : null}
            <button className="cz-btn pri wide" onClick={() => need('pdf')} disabled={!who}>Download PDF</button>
            <button className="cz-btn label wide" disabled={!who} onClick={() => navigate('/label-maker', { state: { fromCosting: true, who, sid, product: meta.product_name, form: set.form, ups: num(set.ups), spb: num(set.spb), lines: rows.map(x => ({ n: x.n, mg: x.mg })) } })}>Next: make the Supplement Facts label →</button>
            <button className="cz-btn ghost wide" onClick={() => need('quote')} disabled={!who || !!enquiryRef || !!busy}>{enquiryRef ? 'Quote requested ✓' : 'Get Ingredientz quote for this formula'}</button>
          </div>
        </aside>
      </main>

      {gate && (
        <div className="cz-modal no-print" role="dialog" aria-modal="true" aria-labelledby="cz-gh" onClick={e => { if (e.target === e.currentTarget) setGate(null); }}>
          <form className="cz-gate" onSubmit={submitGate}>
            <button type="button" className="cz-x" onClick={() => setGate(null)} aria-label="Close">×</button>
            <h3 id="cz-gh">{gate === 'pdf' ? 'Download your costing as a PDF' : 'Get Ingredientz prices'}</h3>
            <p>A few details for {who?.name} at {who?.company}. Your own prices are never shared with us.</p>
            <label className="cz-f">Work email *<input type="email" required autoComplete="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} /></label>
            <div className="cz-two">
              <label className="cz-f">Phone *<input type="tel" required autoComplete="tel" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} /></label>
              <label className="cz-f">Country *<select required value={form.country} onChange={e => setForm(f => ({ ...f, country: e.target.value }))}><option value="">Select</option>{COUNTRIES.map(c => <option key={c}>{c}</option>)}</select></label>
            </div>
            <label className="cz-f">Your role<select value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value }))}><option value="">Select</option>{ROLES.map(c => <option key={c}>{c}</option>)}</select></label>
            <button className="cz-btn pri" type="submit">{gate === 'pdf' ? 'Download PDF' : 'Send request'}</button>
          </form>
        </div>
      )}

      {/* ── printable report (Download PDF → browser "Save as PDF") ── */}
      <section className="cz-print">
        <div className="pr-head"><img src="/logo.png" alt="Ingredientz" /><div><b>Supplement costing report</b><br />{localDate()}</div></div>
        <p><b>Prepared for:</b> {who?.name}, {who?.company}{contact?.email ? ` · ${contact.email}` : ''}</p>
        <p><b>Product:</b> {meta.product_name || 'Formula'} · {FORMS[set.form]} · {set.form === 'pow' ? '' : `${num(set.ups)} per serving · `}{num(set.spb)} servings per bottle · {num(set.bpb).toLocaleString()} bottles per batch · {num(margin)}% raw-material safety margin</p>
        <table><thead><tr><th>Ingredient</th><th>mg / serving</th><th>Price $/kg</th><th>Order kg</th><th>Batch cost</th></tr></thead>
          <tbody>{r.lines.filter(x => x.n.trim()).map((x, i) => <tr key={i}><td>{x.n}</td><td>{num(x.mg)}</td><td>{num(x.p) ? money(num(x.p)) : '—'}</td><td>{fmt(x.kg, 2)}</td><td>{money(x.cost, 0)}</td></tr>)}</tbody></table>
        <table className="pr-sum"><tbody>
          {parts.map(p => <tr key={p[0]}><td>{p[0]} per bottle</td><td>{money(p[1])}</td></tr>)}
          <tr className="b"><td>Total cost per bottle</td><td>{money(r.tot)}</td></tr>
          <tr><td>Cost per serving</td><td>{money(r.perServ, 3)}</td></tr>
          <tr><td>Cost per batch</td><td>{money(r.batch, 0)}</td></tr>
          <tr className="b"><td>Selling price at {num(set.mgn)}% margin</td><td>{money(r.sell)}</td></tr>
        </tbody></table>
        <p className="pr-disc">This costing is calculated only from the data you entered. Please check that nothing is missed — for example freight, duties, shipping, wastage, certification or storage costs — before using it for pricing.</p>
        <p className="pr-foot">Ingredientz · ingredientz.co · sales@ingredientz.co — get Ingredientz prices for this formula at ingredientz.co/costing</p>
      </section>
    </div>
  );
}

/* ── utils ─────────────────────────────────────────────────────────────── */
function num(v) { const n = parseFloat(String(v ?? '').replace(/,/g, '')); return isFinite(n) ? n : 0; }
function rnd(n) { return n >= 1 ? Math.round(n * 100) / 100 : Math.round(n * 1000) / 1000; }
function fmt(n, d) { return n.toLocaleString('en-US', { maximumFractionDigits: d }); }
function money(v, d = 2) { return '$' + (v || 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); }
function localDate() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

const CSS = `
.cz{--navy:#0D1F3C;--teal:#0EA5A0;--teal2:#0b8783;--ink:#14213a;--mute:#5d6b80;--line:#dfe5ec;font-family:'DM Sans',system-ui,sans-serif;color:var(--ink);background:#f3f6f9}
.cz *{box-sizing:border-box;min-width:0}
.cz h1,.cz h2,.cz h3{font-family:'DM Serif Display',Georgia,serif;font-weight:400;margin:0;line-height:1.1}
.cz .num{font-variant-numeric:tabular-nums;white-space:nowrap}
.cz-top{background:var(--navy);color:#fff;padding:36px max(5vw,16px) 40px}
.cz-in{max-width:1300px;margin:0 auto}
.cz-pill{display:inline-block;border:1px solid rgba(255,255,255,.18);color:#2dd4bf;border-radius:999px;padding:5px 14px;font-size:12px;font-weight:600;letter-spacing:.04em}
.cz-top h1{font-size:clamp(32px,4.6vw,50px);margin-top:14px;max-width:22ch;text-wrap:balance}
.cz-top h1 em{color:#2dd4bf}
.cz-top p{color:rgba(255,255,255,.6);max-width:64ch;margin:12px 0 0;font-size:15px;line-height:1.7}
.cz-wrap{display:grid;grid-template-columns:minmax(0,1fr) 380px;gap:24px;padding:24px max(5vw,16px) 64px;max-width:1300px;margin:0 auto;align-items:start}
.cz-card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:20px;margin-bottom:20px}
.cz-card h2{font-size:23px;display:flex;align-items:center;gap:10px}
.cz-start{border:2px solid var(--teal)}
.cz-step{display:inline-grid;place-items:center;width:30px;height:30px;border-radius:50%;background:var(--navy);color:#2dd4bf;font:700 14px 'DM Sans',sans-serif;flex:none}
.cz-sub{color:var(--mute);font-size:14px;margin:6px 0 14px}
.cz-srow{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;gap:12px;align-items:end}
.cz-done{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;font-weight:600}
.cz-off{opacity:.4;pointer-events:none;user-select:none}
.cz-btn{min-height:44px;padding:0 18px;border-radius:10px;border:1px solid var(--line);background:#fff;color:var(--ink);font:600 15px 'DM Sans',sans-serif;cursor:pointer}
.cz-btn.pri{background:var(--teal);color:#fff;border-color:var(--teal)}
.cz-btn.sm{min-height:36px;padding:0 12px;font-size:13px}
.cz-btn:disabled{opacity:.55;cursor:default}
.cz-btn:focus-visible,.cz input:focus-visible,.cz select:focus-visible,.cz-chip:focus-visible{outline:3px solid #2dd4bf;outline-offset:2px}
.cz-f{font-size:13px;font-weight:600;color:var(--mute);display:grid;gap:4px}
.cz input,.cz select{width:100%;min-height:44px;border:1px solid var(--line);border-radius:8px;padding:0 10px;background:#fff;color:var(--ink);font:16px 'DM Sans',sans-serif}
.cz input[type=number]{text-align:right}
.cz-drop{border:2px dashed var(--line);border-radius:12px;padding:18px;display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between}
.cz-drop b{display:block}.cz-drop span{font-size:14px;color:var(--mute)}
.cz-err{background:#FEF2F2;border:1px solid #FECACA;color:#B91C1C;border-radius:10px;padding:10px 14px;font-size:13px;margin:12px 0}
.cz-t{width:100%;border-collapse:collapse;margin-top:12px}
.cz-t th{font-size:12px;color:var(--mute);font-weight:600;text-align:left;padding:8px 6px;border-bottom:1px solid var(--line)}
.cz-t td{padding:6px;border-bottom:1px solid var(--line);vertical-align:middle}
.cz-t .r{text-align:right}
.cz-t td:first-child{width:36%}
.cz-del{background:none;border:0;color:var(--mute);font-size:20px;cursor:pointer;width:36px;height:36px}
.cz-row{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}
.cz-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px}
.cz-ml{font-size:13px;font-weight:600;color:var(--mute);margin:16px 0 6px}
.cz-chips{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.cz-chip{min-height:40px;padding:0 16px;border-radius:999px;border:1px solid var(--line);background:#fff;color:var(--ink);font:700 15px 'DM Sans',sans-serif;cursor:pointer}
.cz-chip.on{background:var(--teal);color:#fff;border-color:var(--teal)}
.cz .cz-cust{width:110px;min-height:40px}
.cz-res{position:sticky;top:90px;background:var(--navy);color:#fff;border-radius:16px;padding:22px}
.cz-res .k{font-size:13px;color:rgba(255,255,255,.55)}
.cz-big{font-family:'DM Serif Display',serif;font-size:clamp(42px,6vw,58px);line-height:1;color:#2dd4bf;margin:6px 0 4px}
.cz-tri{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:18px 0;border-top:1px solid rgba(255,255,255,.1);padding-top:16px}
.cz-tri b{display:block;font-size:18px}
.cz-bar{display:flex;height:14px;border-radius:7px;overflow:hidden;margin:8px 0 10px;background:rgba(255,255,255,.08)}
.cz-bar i{display:block;height:100%;transition:width .4s}
.cz-leg{display:grid;gap:4px;font-size:14px}
.cz-leg div{display:flex;justify-content:space-between;gap:10px}
.cz-leg s{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px;text-decoration:none}
.cz-sell{margin-top:18px;background:#2dd4bf;color:var(--navy);border-radius:12px;padding:14px 16px;display:flex;justify-content:space-between;align-items:baseline;gap:10px;font-weight:600}
.cz-sell b{font-size:26px}
.cz-disc{font-size:12.5px;line-height:1.5;color:rgba(255,255,255,.72);background:rgba(255,255,255,.06);border-left:3px solid #C9A84C;border-radius:6px;padding:10px 12px;margin:16px 0 0}
.cz-ok{background:#E9F5EE;color:#1E7A46;border-radius:10px;padding:10px 12px;font-size:13px;margin-top:14px;font-weight:600}
.cz-btn.wide{width:100%;margin-top:12px}
.cz-btn.label{background:#f4c542;color:#1b1b1b;border-color:#f4c542}
.cz-btn.ghost{background:transparent;color:#fff;border-color:rgba(255,255,255,.25)}
.cz-modal{position:fixed;inset:0;background:rgba(8,16,32,.6);display:grid;place-items:center;padding:16px;z-index:1000}
.cz-gate{background:#fff;border-radius:14px;padding:22px;width:min(460px,100%);position:relative;display:grid;gap:10px;max-height:92vh;overflow:auto}
.cz-gate h3{font-size:24px;padding-right:30px}
.cz-gate p{font-size:14px;color:var(--mute);margin:0}
.cz-two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}
.cz-x{position:absolute;top:8px;right:8px;width:40px;height:40px;border:0;background:none;font-size:24px;color:var(--mute);cursor:pointer}
.cz-print{display:none}
@media(max-width:900px){.cz-wrap{grid-template-columns:minmax(0,1fr)}.cz-res{position:static}}
@media(max-width:640px){.cz-srow{grid-template-columns:minmax(0,1fr)}
 .cz-t thead{display:none}.cz-t tr{display:grid;padding-block:10px;border-bottom:1px solid var(--line)}
 .cz-t td{display:flow-root;border:0;padding:3px 0;padding-inline-start:8em;text-align:start}
 .cz-t td::before{content:attr(data-l);float:inline-start;width:7.5em;margin-inline-start:-8em;font-size:12px;color:var(--mute);padding-top:10px}
 .cz-t td:last-child{padding-inline-start:0}
 .cz-t td:first-child{width:auto}}
@media(max-width:420px){.cz-two{grid-template-columns:minmax(0,1fr)}}
@media (prefers-reduced-motion:reduce){.cz *{transition:none!important}}
@media print{
 body *{visibility:hidden}
 .cz-print,.cz-print *{visibility:visible}
 .cz-print{display:block;position:absolute;left:0;top:0;width:100%;padding:24px;font:12px/1.5 'DM Sans',sans-serif;color:#000}
 .pr-head{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0EA5A0;padding-bottom:10px;margin-bottom:14px;text-align:right}
 .pr-head img{height:36px}
 .cz-print table{width:100%;border-collapse:collapse;margin:10px 0}
 .cz-print th,.cz-print td{border-bottom:1px solid #ddd;padding:5px 6px;text-align:left}
 .cz-print td+td,.cz-print th+th{text-align:right}
 .pr-sum{width:60%!important;margin-left:auto!important}
 .pr-sum .b td{font-weight:700;border-top:2px solid #000}
 .pr-disc{border-left:3px solid #C9A84C;padding:6px 10px;background:#faf6ee}
 .pr-foot{color:#555;margin-top:18px;font-size:11px}
}
`;
