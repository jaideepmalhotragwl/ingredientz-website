/* =========================================================================
   LabelMaker.jsx — free Supplement Facts label maker (ingredientz.co/label-maker)
   ---------------------------------------------------------------------------
   US (FDA) format only in V1. Adults & children 4+ Daily Values (2016 rule).
   Flow:
     0. Name + company → costing_start(..., 'Label Maker') saves a row in
        costing_sessions straight away. Arriving from /costing reuses that
        visitor and formula (router state).
     1. Product + serving. Optional scan via extract-label (called, never modified).
     2. Nutrients with a DV — auto unit, % DV, FDA order.
     3. Ingredients without a DV (†).
     4. Other ingredients, allergens, use, warnings, distributor, DSHEA box.
   "For reference only" disclaimer shown on page, in the form and on downloads.
   Download PDF / image / quote → email, phone, country required.
   ========================================================================= */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { toPng } from 'html-to-image';
import { supabase } from '../lib/supabase';

const EDGE = 'https://eytoryygkxjslfvsqanl.supabase.co/functions/v1/extract-label';
const COUNTRIES = ['United States', 'Canada', 'United Kingdom', 'Germany', 'France', 'Spain', 'Italy', 'Netherlands', 'India', 'UAE', 'Australia', 'Other'];
const FORMS = ['Capsules', 'Softgels', 'Tablets', 'Gummies', 'Scoop'];
const FORM_FROM_COSTING = { cap: 'Capsules', soft: 'Softgels', tab: 'Tablets', gum: 'Gummies', pow: 'Scoop' };
const DISCLAIMER = 'For reference only. This label is a draft built only from the data you entered. It is not regulatory advice. Please get it checked and reviewed by a certified FDA labeling consultant before printing, selling or taking any other action. You are responsible for label compliance in your market.';
// [name, unit, DV (adults & children 4+), indent level] — in Supplement Facts order
const NUT = [
  ['Calories', '', null], ['Total Fat', 'g', 78], ['Saturated Fat', 'g', 20, 1], ['Trans Fat', 'g', null, 1], ['Cholesterol', 'mg', 300], ['Sodium', 'mg', 2300],
  ['Total Carbohydrate', 'g', 275], ['Dietary Fiber', 'g', 28, 1], ['Total Sugars', 'g', null, 1], ['Includes Added Sugars', 'g', 50, 2], ['Protein', 'g', 50],
  ['Vitamin A', 'mcg RAE', 900], ['Vitamin C', 'mg', 90], ['Vitamin D', 'mcg', 20], ['Vitamin E', 'mg', 15], ['Vitamin K', 'mcg', 120],
  ['Thiamin', 'mg', 1.2], ['Riboflavin', 'mg', 1.3], ['Niacin', 'mg NE', 16], ['Vitamin B6', 'mg', 1.7], ['Folate', 'mcg DFE', 400], ['Vitamin B12', 'mcg', 2.4],
  ['Biotin', 'mcg', 30], ['Pantothenic Acid', 'mg', 5], ['Choline', 'mg', 550], ['Calcium', 'mg', 1300], ['Iron', 'mg', 18], ['Phosphorus', 'mg', 1250],
  ['Iodine', 'mcg', 150], ['Magnesium', 'mg', 420], ['Zinc', 'mg', 11], ['Selenium', 'mcg', 55], ['Copper', 'mg', 0.9], ['Manganese', 'mg', 2.3],
  ['Chromium', 'mcg', 35], ['Molybdenum', 'mcg', 45], ['Chloride', 'mg', 2300], ['Potassium', 'mg', 4700]];
const ORDER = Object.fromEntries(NUT.map((n, i) => [n[0], i]));
const MATCH = [ // label-reader names → FDA nutrient
  [/vitamin\s*a\b/i, 'Vitamin A'], [/vitamin\s*c\b|ascorbic/i, 'Vitamin C'], [/vitamin\s*d/i, 'Vitamin D'], [/vitamin\s*e\b|tocopher/i, 'Vitamin E'],
  [/vitamin\s*k/i, 'Vitamin K'], [/thiamin|vitamin\s*b1\b/i, 'Thiamin'], [/riboflavin|vitamin\s*b2\b/i, 'Riboflavin'], [/niacin|vitamin\s*b3\b/i, 'Niacin'],
  [/vitamin\s*b6|pyridox/i, 'Vitamin B6'], [/folate|folic/i, 'Folate'], [/vitamin\s*b12|cobalamin/i, 'Vitamin B12'], [/biotin/i, 'Biotin'],
  [/pantothen/i, 'Pantothenic Acid'], [/choline/i, 'Choline'], [/calcium/i, 'Calcium'], [/\biron\b/i, 'Iron'], [/phosph/i, 'Phosphorus'], [/iodine/i, 'Iodine'],
  [/magnesium/i, 'Magnesium'], [/zinc/i, 'Zinc'], [/selenium/i, 'Selenium'], [/copper/i, 'Copper'], [/manganese/i, 'Manganese'], [/chromium/i, 'Chromium'],
  [/molybden/i, 'Molybdenum'], [/potassium/i, 'Potassium'], [/sodium/i, 'Sodium']];

export default function LabelMaker() {
  const loc = useLocation();
  const from = loc.state && loc.state.fromCosting ? loc.state : null;
  const [who, setWho] = useState(from ? from.who : null);
  const [sid, setSid] = useState(from ? from.sid : null);
  const [start, setStart] = useState({ name: '', company: '' });
  const [p, setP] = useState({
    pname: from?.product || '', pform: from ? (FORM_FROM_COSTING[from.form] || 'Capsules') : 'Capsules',
    pups: from?.ups || 2, pspc: from?.spb || 30,
    other: '', allergen: '', use: '', warn: '', dist: '', dshea: true,
  });
  const [nut, setNut] = useState([]);
  const [bot, setBot] = useState(from ? splitFromCosting(from.lines).bot : [{ n: '', a: '', u: 'mg' }]);
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [contact, setContact] = useState(null);
  const [gate, setGate] = useState(null);
  const [form, setForm] = useState({ email: '', phone: '', country: '' });
  const [enquiryRef, setEnquiryRef] = useState('');
  const fileRef = useRef(); const labelRef = useRef();

  useEffect(() => { if (from) setNut(splitFromCosting(from.lines).nut); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const sortedNut = useMemo(() => [...nut].sort((x, y) => ORDER[x.n] - ORDER[y.n]), [nut]);
  const set = k => e => setP(s => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  // save what the label is made of (names + amounts only) a moment after edits
  useEffect(() => {
    if (!sid) return;
    const t = setTimeout(() => save({}), 2500);
    return () => clearTimeout(t);
  }, [sid, nut, bot, p.pname, p.pform, p.pups, p.pspc]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save(extra) {
    if (!sid) return;
    const formula = [
      ...sortedNut.filter(x => x.a !== '').map(x => ({ name: x.n, amount: num(x.a), unit: NUT[ORDER[x.n]][1] })),
      ...bot.filter(x => x.n.trim()).map(x => ({ name: x.n.trim(), amount: num(x.a), unit: x.u })),
    ];
    try {
      await supabase.rpc('costing_save', { p_id: sid, p: {
        product_name: p.pname, dosage_form: p.pform, units_per_serving: num(p.pups), servings_per_bottle: num(p.pspc), formula, ...extra } });
    } catch (e) { /* best effort */ }
  }
  async function begin(e) {
    e.preventDefault();
    const name = start.name.trim(), company = start.company.trim();
    if (!name || !company) return;
    setWho({ name, company });
    if (!sid) {
      try { const { data, error } = await supabase.rpc('costing_start', { p_name: name, p_company: company, p_source: 'Label Maker' }); if (!error) setSid(data); } catch (e2) { /* tool still works */ }
    } else save({ contact_name: name, company });
  }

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
      const sp = splitFromCosting(data.ingredients.map(i => ({ n: i.ingredient || '', mg: i.mg_per_unit ?? '' })));
      setNut(sp.nut); setBot(sp.bot.length ? sp.bot : [{ n: '', a: '', u: 'mg' }]);
      const df = String(data.dosage_form || '').toLowerCase();
      const pform = df.includes('gumm') ? 'Gummies' : df.includes('soft') ? 'Softgels' : df.includes('tab') ? 'Tablets' : df.includes('powder') || df.includes('scoop') ? 'Scoop' : df.includes('cap') ? 'Capsules' : p.pform;
      const per = parseInt(String(data.serving_size || '').match(/\d+/)?.[0] || '', 10);
      setP(s => ({ ...s, pname: data.product_name || s.pname, pform, pups: per > 0 && per < 20 ? per : s.pups }));
      await save({ label_scanned: true });
    } catch (e) { setErr(e.message || String(e)); }
    setBusy('');
  }

  // gated actions
  function need(kind) { if (contact) run(kind, contact); else setGate(kind); }
  async function submitGate(e) {
    e.preventDefault();
    const c = { ...form, name: who.name, company: who.company };
    setContact(c); const kind = gate; setGate(null);
    await save({ email: c.email, phone: c.phone, country: c.country });
    run(kind, c);
  }
  async function run(kind, c) {
    if (kind === 'pdf') { await save({ pdf: true }); setTimeout(() => window.print(), 50); return; }
    if (kind === 'png') {
      try {
        const dataUrl = await toPng(labelRef.current.firstChild, { pixelRatio: 3, backgroundColor: '#ffffff', skipFonts: true });
        const blob = await (await fetch(dataUrl)).blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = `${(p.pname || 'supplement-facts').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-label.png`;
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
        await save({ pdf: true });
      } catch (e2) { setErr('Could not create the image. Please try Download PDF instead.'); }
      return;
    }
    if (kind === 'quote') {
      const products = [...sortedNut.map(x => x.n), ...bot.filter(x => x.n.trim()).map(x => x.n.trim())].map(n => ({ name: n, qty: '', unit: 'kg' }));
      if (!products.length) { setErr('Add at least one ingredient before asking for a quote.'); return; }
      setBusy('Sending your request…'); setErr('');
      try {
        const { data, error } = await supabase.from('enquiries').insert({
          customer_name: c.company, contact_person: c.name, email: c.email, customer_email: c.email,
          phone: c.phone || null, country: c.country || null, products, source: 'Label Maker',
          stage: 'New Enquiry', priority: 'Medium', enquiry_date: localDate(),
          notes: `Label Maker · ${p.pname || 'product'} (${p.pform}) · ${num(p.pups)} per serving · ${num(p.pspc)} servings — quantities to be confirmed with customer`,
        }).select('id, quarter_ref').single();
        if (error) throw error;
        setEnquiryRef(data?.quarter_ref ? `ENQ-${data.id} · ${data.quarter_ref}` : `ENQ-${data.id}`);
        await save({ enquiry_id: data.id });
      } catch (e2) { setErr('Could not send your request. Please try again or email sales@ingredientz.co.'); }
      setBusy('');
    }
  }

  const unitWord = p.pform === 'Scoop' ? (num(p.pups) === 1 ? 'Scoop' : 'Scoops') : (num(p.pups) === 1 ? p.pform.replace(/s$/, '') : p.pform);
  const nutRows = sortedNut.filter(x => x.a !== '');
  const botRows = bot.filter(x => x.n.trim());
  const hasMacro = nutRows.some(x => ORDER[x.n] <= 10 && NUT[ORDER[x.n]][2] != null);
  const hasDagger = botRows.length > 0 || nutRows.some(x => NUT[ORDER[x.n]][2] == null);

  const Panel = (
    <div className="lm-out">
      <div className="lm-sf">
        <p className="t">Supplement Facts</p>
        <div>Serving Size {num(p.pups)} {unitWord}</div>
        <div>Servings Per Container {num(p.pspc)}</div>
        <div className="thick" />
        <div className="hd"><span>Amount Per Serving</span><span>% Daily Value</span></div>
        {nutRows.map(x => { const d = NUT[ORDER[x.n]]; const v = dv(x.n, x.a); return (
          <div key={x.n} className="row" style={{ paddingLeft: d[3] ? d[3] * 12 : 0 }}><span>{x.n}</span><span className="a">{num(x.a)} {d[1]}</span><span className="p">{v ?? (d[2] == null ? '' : '†')}</span></div>); })}
        {nutRows.length > 0 && botRows.length > 0 && <div className="med" />}
        {botRows.map((x, i) => <div key={i} className="row"><span>{x.n}</span><span className="a">{x.a === '' ? '' : `${num(x.a)} ${x.u}`}</span><span className="p">†</span></div>)}
        <div className="thick" style={{ borderTopWidth: 5 }} />
        {hasMacro && <div className="foot">Percent Daily Values are based on a 2,000 calorie diet.</div>}
        {hasDagger && <div className="foot">† Daily Value not established.</div>}
      </div>
      <div className="lm-below">
        {p.other && <div><b>Other ingredients:</b> {p.other}</div>}
        {p.allergen && <div><b>Contains:</b> {p.allergen}</div>}
        {p.use && <div><b>Suggested use:</b> {p.use}</div>}
        {p.warn && <div><b>Warnings:</b> {p.warn}</div>}
        {p.dshea && <div className="dshea">*These statements have not been evaluated by the Food and Drug Administration. This product is not intended to diagnose, treat, cure, or prevent any disease.</div>}
        {p.dist && <div>Distributed by: {p.dist}</div>}
      </div>
      <div className="lm-draft">DRAFT — {DISCLAIMER} Made with the free Ingredientz Label Maker · www.ingredientz.co/label-maker</div>
    </div>
  );

  return (
    <div className="lm">
      <style>{CSS}</style>
      <header className="lm-top no-print">
        <div className="lm-in">
          <span className="lm-pill">NEW · FREE TOOL</span>
          <h1>Make your <em>Supplement Facts</em> label in minutes</h1>
          <p>Add your serving size, vitamins, minerals and botanicals. We order them the FDA way, work out % Daily Value, and draw the panel as you type.</p>
          <div className="lm-ref"><b>For reference only</b> — always get your final label reviewed by a certified FDA consultant before taking any action.</div>
        </div>
      </header>

      <main className="lm-wrap no-print">
        <div>
          <section className="lm-card lm-start">
            {!who ? (
              <form onSubmit={begin}>
                <h2>Let's start</h2>
                <p className="lm-sub">Tell us who's making this label — that's all we need to begin.</p>
                <div className="lm-srow">
                  <label className="lm-f">Your name *<input required value={start.name} onChange={e => setStart(s => ({ ...s, name: e.target.value }))} autoComplete="name" /></label>
                  <label className="lm-f">Company *<input required value={start.company} onChange={e => setStart(s => ({ ...s, company: e.target.value }))} autoComplete="organization" /></label>
                  <button className="lm-btn pri" type="submit">Start →</button>
                </div>
              </form>
            ) : (
              <div className="lm-done"><span>Label for {who.name}, {who.company}{from ? ' · formula carried over from your costing' : ''}</span><button className="lm-btn sm" onClick={() => { setStart({ name: who.name, company: who.company }); setWho(null); }}>Edit</button></div>
            )}
          </section>

          <div className={who ? '' : 'lm-off'} aria-disabled={!who}>
            <section className="lm-card">
              <h2><span className="lm-step">1</span>Product and serving</h2>
              <p className="lm-sub">Have an existing label? Scan it and we fill everything in. Haven't costed your formula yet? <Link to="/costing">Try the Costing Tool</Link>.</p>
              <div className="lm-grid">
                <label className="lm-f">Product name<input value={p.pname} onChange={set('pname')} /></label>
                <label className="lm-f">Dosage form<select value={p.pform} onChange={set('pform')}>{FORMS.map(x => <option key={x}>{x}</option>)}</select></label>
                <label className="lm-f">Units per serving<input type="number" min="1" value={p.pups} onChange={set('pups')} /></label>
                <label className="lm-f">Servings per container<input type="number" min="1" value={p.pspc} onChange={set('pspc')} /></label>
              </div>
              <div className="lm-row">
                <button className="lm-btn sm" onClick={() => fileRef.current.click()} disabled={!!busy}>{busy || 'Scan an existing label'}</button>
                <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden onChange={e => { scan(e.target.files[0]); e.target.value = ''; }} />
              </div>
              {err && <div className="lm-err">{err}</div>}
            </section>

            <section className="lm-card">
              <h2><span className="lm-step">2</span>Vitamins, minerals and nutrients</h2>
              <p className="lm-sub">Pick from the FDA list — the unit and % Daily Value fill in automatically (adults and children 4+).</p>
              <table className="lm-t">
                <thead><tr><th>Nutrient</th><th className="r">Amount</th><th>Unit</th><th className="r">% DV</th><th></th></tr></thead>
                <tbody>{sortedNut.map(x => (
                  <tr key={x.n}>
                    <td data-l="Nutrient">{x.n}</td>
                    <td data-l="Amount"><input type="number" min="0" step="any" value={x.a} onChange={e => setNut(ns => ns.map(y => y.n === x.n ? { ...y, a: e.target.value } : y))} aria-label={`${x.n} amount`} /></td>
                    <td data-l="Unit">{NUT[ORDER[x.n]][1]}</td>
                    <td data-l="% DV" className="r dv">{dv(x.n, x.a) ?? '—'}</td>
                    <td><button className="lm-del" onClick={() => setNut(ns => ns.filter(y => y.n !== x.n))} aria-label="Remove">×</button></td>
                  </tr>))}
                </tbody>
              </table>
              <div className="lm-row">
                <select value={pick} onChange={e => setPick(e.target.value)} aria-label="Add a nutrient" className="lm-pick">
                  <option value="">Choose a nutrient…</option>
                  {NUT.filter(n => !nut.some(x => x.n === n[0])).map(n => <option key={n[0]}>{n[0]}</option>)}
                </select>
                <button className="lm-btn sm" onClick={() => { if (pick) { setNut(ns => [...ns, { n: pick, a: '' }]); setPick(''); } }}>+ Add</button>
              </div>
            </section>

            <section className="lm-card">
              <h2><span className="lm-step">3</span>Other ingredients with no Daily Value</h2>
              <p className="lm-sub">Botanicals, extracts, amino acids, probiotics. These show with † on the label. Add the plant part and standardisation in the name.</p>
              <table className="lm-t">
                <thead><tr><th>Ingredient</th><th className="r">Amount</th><th>Unit</th><th></th></tr></thead>
                <tbody>{bot.map((x, i) => (
                  <tr key={i}>
                    <td data-l="Ingredient"><input value={x.n} placeholder="e.g. Ashwagandha root extract" onChange={e => setBot(bs => bs.map((y, j) => j === i ? { ...y, n: e.target.value } : y))} aria-label="Ingredient" /></td>
                    <td data-l="Amount"><input type="number" min="0" step="any" value={x.a} onChange={e => setBot(bs => bs.map((y, j) => j === i ? { ...y, a: e.target.value } : y))} aria-label="Amount" /></td>
                    <td data-l="Unit"><select value={x.u} onChange={e => setBot(bs => bs.map((y, j) => j === i ? { ...y, u: e.target.value } : y))} aria-label="Unit">{['mg', 'mcg', 'g', 'Billion CFU'].map(u => <option key={u}>{u}</option>)}</select></td>
                    <td><button className="lm-del" onClick={() => setBot(bs => bs.filter((_, j) => j !== i))} aria-label="Remove">×</button></td>
                  </tr>))}
                </tbody>
              </table>
              <div className="lm-row"><button className="lm-btn sm" onClick={() => setBot(bs => [...bs, { n: '', a: '', u: 'mg' }])}>+ Add ingredient</button></div>
            </section>

            <section className="lm-card">
              <h2><span className="lm-step">4</span>Below the panel</h2>
              <div style={{ display: 'grid', gap: 14 }}>
                <label className="lm-f">Other ingredients<textarea value={p.other} onChange={set('other')} placeholder="e.g. Hypromellose (vegetable capsule), microcrystalline cellulose, magnesium stearate." /></label>
                <label className="lm-f">Contains (allergens)<input value={p.allergen} onChange={set('allergen')} placeholder="e.g. Soy, Milk — leave blank if none" /></label>
                <label className="lm-f">Suggested use<input value={p.use} onChange={set('use')} placeholder="e.g. Adults take 2 capsules daily with food." /></label>
                <label className="lm-f">Warnings<textarea value={p.warn} onChange={set('warn')} placeholder="e.g. Consult your healthcare provider before use if pregnant, nursing or taking medication. Keep out of reach of children." /></label>
                <label className="lm-f">Manufactured / distributed by<input value={p.dist} onChange={set('dist')} placeholder="Company name, City, State ZIP" /></label>
              </div>
              <label className="lm-chk"><input type="checkbox" checked={p.dshea} onChange={set('dshea')} /><span>Add the FDA disclaimer ("These statements have not been evaluated…") — needed if your label makes a structure/function claim.</span></label>
            </section>
          </div>
        </div>

        <aside className="lm-side">
          <div className="lm-sfwrap" aria-live="polite" ref={labelRef}>{Panel}</div>
          <p className="lm-disc"><b>For reference only.</b> {DISCLAIMER.replace('For reference only. ', '')}</p>
          {enquiryRef && <div className="lm-ok">Request received — {enquiryRef}. Our sourcing team will send Ingredientz prices to {contact?.email}.</div>}
          <div className="lm-acts">
            <button className="lm-btn teal" onClick={() => need('pdf')} disabled={!who}>Download PDF</button>
            <button className="lm-btn teal" onClick={() => need('png')} disabled={!who}>Download image</button>
          </div>
          <button className="lm-btn navy" onClick={() => need('quote')} disabled={!who || !!enquiryRef || !!busy}>{enquiryRef ? 'Quote requested ✓' : 'Get Ingredientz quote for these ingredients'}</button>
        </aside>
      </main>

      {gate && (
        <div className="lm-modal no-print" role="dialog" aria-modal="true" aria-labelledby="lm-gh" onClick={e => { if (e.target === e.currentTarget) setGate(null); }}>
          <form className="lm-gate" onSubmit={submitGate}>
            <button type="button" className="lm-x" onClick={() => setGate(null)} aria-label="Close">×</button>
            <h3 id="lm-gh">{gate === 'quote' ? 'Get Ingredientz prices' : gate === 'png' ? 'Download your label as an image' : 'Download your label as a PDF'}</h3>
            <p>A few details for {who?.name} at {who?.company}. Remember: the label is for reference only — get it reviewed by a certified FDA consultant before use.</p>
            <label className="lm-f">Work email *<input type="email" required autoComplete="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} /></label>
            <div className="lm-two">
              <label className="lm-f">Phone *<input type="tel" required autoComplete="tel" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} /></label>
              <label className="lm-f">Country *<select required value={form.country} onChange={e => setForm(f => ({ ...f, country: e.target.value }))}><option value="">Select</option>{COUNTRIES.map(c => <option key={c}>{c}</option>)}</select></label>
            </div>
            <button className="lm-btn pri" type="submit">{gate === 'quote' ? 'Send request' : 'Download'}</button>
          </form>
        </div>
      )}

      <section className="lm-print">{Panel}</section>
    </div>
  );
}

/* ── helpers ─────────────────────────────────────────────────────────── */
function splitFromCosting(lines) { // [{n, mg}] → nutrients (converted to FDA unit) + other ingredients
  const nut = [], bot = [];
  (lines || []).forEach(l => {
    const name = String(l.n || '').trim(); if (!name) return;
    const hit = MATCH.find(([re]) => re.test(name));
    if (hit && !nut.some(x => x.n === hit[1])) {
      const unit = NUT[ORDER[hit[1]]][1]; const mg = num(l.mg);
      const a = mg ? (unit.startsWith('mcg') ? +(mg * 1000).toFixed(2) : unit === 'g' ? +(mg / 1000).toFixed(3) : mg) : '';
      nut.push({ n: hit[1], a });
    } else bot.push({ n: name, a: l.mg === '' || l.mg == null ? '' : num(l.mg), u: 'mg' });
  });
  return { nut, bot };
}
function dv(n, a) { const d = NUT[ORDER[n]]; if (!d || d[2] == null || a === '' || isNaN(+a)) return null; const v = +a / d[2] * 100; return v > 0 && v < 1 ? '<1%' : Math.round(v) + '%'; }
function num(v) { const n = parseFloat(String(v ?? '').replace(/,/g, '')); return isFinite(n) ? n : 0; }
function localDate() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

const CSS = `
.lm{--navy:#0D1F3C;--teal:#0EA5A0;--ink:#14213a;--mute:#5d6b80;--line:#dfe5ec;font-family:'DM Sans',system-ui,sans-serif;color:var(--ink);background:#f3f6f9}
.lm *{box-sizing:border-box;min-width:0}
.lm h1,.lm h2,.lm h3{font-family:'DM Serif Display',Georgia,serif;font-weight:400;margin:0;line-height:1.1}
.lm-top{background:var(--navy);color:#fff;padding:36px max(5vw,16px) 40px}
.lm-in{max-width:1300px;margin:0 auto}
.lm-pill{display:inline-block;border:1px solid rgba(255,255,255,.18);color:#2dd4bf;border-radius:999px;padding:5px 14px;font-size:12px;font-weight:600;letter-spacing:.04em}
.lm-top h1{font-size:clamp(32px,4.6vw,50px);margin-top:14px;max-width:22ch;text-wrap:balance}
.lm-top h1 em{color:#2dd4bf}
.lm-top p{color:rgba(255,255,255,.6);max-width:64ch;margin:12px 0 0;font-size:15px;line-height:1.7}
.lm-ref{display:inline-block;margin-top:16px;background:rgba(244,197,66,.12);border:1px solid #f4c542;color:#f7dc8a;border-radius:10px;padding:8px 14px;font-size:14px}
.lm-ref b{color:#f4c542}
.lm-wrap{display:grid;grid-template-columns:minmax(0,1fr) 420px;gap:24px;padding:24px max(5vw,16px) 64px;max-width:1300px;margin:0 auto;align-items:start}
.lm-card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:20px;margin-bottom:20px}
.lm-card h2{font-size:23px;display:flex;align-items:center;gap:10px}
.lm-start{border:2px solid var(--teal)}
.lm-step{display:inline-grid;place-items:center;width:30px;height:30px;border-radius:50%;background:var(--navy);color:#2dd4bf;font:700 14px 'DM Sans',sans-serif;flex:none}
.lm-sub{color:var(--mute);font-size:14px;margin:6px 0 14px}
.lm-sub a{color:var(--teal);font-weight:600}
.lm-srow{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;gap:12px;align-items:end}
.lm-done{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;font-weight:600}
.lm-off{opacity:.4;pointer-events:none;user-select:none}
.lm-btn{min-height:44px;padding:0 18px;border-radius:10px;border:1px solid var(--line);background:#fff;color:var(--ink);font:600 15px 'DM Sans',sans-serif;cursor:pointer}
.lm-btn.pri{background:var(--teal);color:#fff;border-color:var(--teal)}
.lm-btn.sm{min-height:36px;padding:0 12px;font-size:13px}
.lm-btn.teal{background:#2dd4bf;color:var(--navy);border-color:#2dd4bf}
.lm-btn.navy{width:100%;margin-top:10px;background:var(--navy);color:#fff;border-color:var(--navy)}
.lm-btn:disabled{opacity:.55;cursor:default}
.lm-btn:focus-visible,.lm input:focus-visible,.lm select:focus-visible,.lm textarea:focus-visible{outline:3px solid #2dd4bf;outline-offset:2px}
.lm-f{font-size:13px;font-weight:600;color:var(--mute);display:grid;gap:4px}
.lm input,.lm select,.lm textarea{width:100%;min-height:44px;border:1px solid var(--line);border-radius:8px;padding:0 10px;background:#fff;color:var(--ink);font:16px 'DM Sans',sans-serif}
.lm textarea{min-height:70px;padding:10px;resize:vertical}
.lm input[type=number]{text-align:right}
.lm-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px}
.lm-row{display:flex;gap:10px;flex-wrap:wrap;margin-top:12px;align-items:center}
.lm .lm-pick{width:auto;flex:1;min-width:200px}
.lm-err{background:#FEF2F2;border:1px solid #FECACA;color:#B91C1C;border-radius:10px;padding:10px 14px;font-size:13px;margin:12px 0 0}
.lm-t{width:100%;border-collapse:collapse;margin-top:6px}
.lm-t th{font-size:12px;color:var(--mute);font-weight:600;text-align:left;padding:6px;border-bottom:1px solid var(--line)}
.lm-t td{padding:5px 6px;border-bottom:1px solid var(--line);vertical-align:middle}
.lm-t .r{text-align:right}.lm-t .dv{color:var(--mute);white-space:nowrap}
.lm-del{background:none;border:0;color:var(--mute);font-size:20px;cursor:pointer;width:36px;height:36px}
.lm-chk{display:flex;gap:10px;align-items:flex-start;font-size:14px;margin-top:12px}
.lm .lm-chk input{width:20px;min-height:20px;margin-top:2px}
.lm-side{position:sticky;top:90px}
.lm-sfwrap{background:#fff;border:1px solid var(--line);border-radius:16px;padding:20px;display:grid;justify-items:center}
.lm-out{width:340px;max-width:100%;background:#fff;padding:2px}
.lm-sf{border:2px solid #000;padding:6px 8px;font:13px/1.25 Arial,Helvetica,sans-serif;color:#000;background:#fff}
.lm-sf .t{font:900 30px/1 'Arial Black',Arial,sans-serif;letter-spacing:-.5px;margin:0 0 2px}
.lm-sf .thick{border-top:9px solid #000;margin:3px 0 1px}
.lm-sf .med{border-top:4px solid #000;margin:2px 0}
.lm-sf .hd{display:flex;justify-content:space-between;font-weight:700;font-size:11px;padding:2px 0;border-bottom:1px solid #000}
.lm-sf .row{display:grid;grid-template-columns:minmax(0,1fr) auto 52px;gap:6px;padding:2px 0;border-bottom:1px solid #000}
.lm-sf .a{text-align:right;white-space:nowrap}.lm-sf .p{text-align:right;font-weight:700;white-space:nowrap}
.lm-sf .foot{font-size:10.5px;padding-top:3px}
.lm-below{font:11.5px/1.4 Arial,Helvetica,sans-serif;color:#000;margin-top:10px;display:grid;gap:5px}
.lm-below .dshea{border:1px solid #000;padding:4px 6px;font-weight:700;font-size:10.5px}
.lm-draft{margin-top:10px;font:9.5px/1.35 Arial,Helvetica,sans-serif;color:#7a5a00;background:#fff8e1;border:1px dashed #d9a400;padding:5px 7px}
.lm-disc{font-size:13px;line-height:1.5;color:#dbe3ee;background:var(--navy);border-left:3px solid #f4c542;border-radius:10px;padding:12px 14px;margin:14px 0 0}
.lm-disc b{color:#f4c542}
.lm-ok{background:#E9F5EE;color:#1E7A46;border-radius:10px;padding:10px 12px;font-size:13px;margin-top:12px;font-weight:600}
.lm-acts{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px;margin-top:12px}
.lm-modal{position:fixed;inset:0;background:rgba(8,16,32,.6);display:grid;place-items:center;padding:16px;z-index:1000}
.lm-gate{background:#fff;border-radius:14px;padding:22px;width:min(460px,100%);position:relative;display:grid;gap:10px;max-height:92vh;overflow:auto}
.lm-gate h3{font-size:24px;padding-right:30px}
.lm-gate p{font-size:14px;color:var(--mute);margin:0}
.lm-two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}
.lm-x{position:absolute;top:8px;right:8px;width:40px;height:40px;border:0;background:none;font-size:24px;color:var(--mute);cursor:pointer}
.lm-print{display:none}
@media(max-width:960px){.lm-wrap{grid-template-columns:minmax(0,1fr)}.lm-side{position:static}}
@media(max-width:640px){.lm-srow{grid-template-columns:minmax(0,1fr)}
 .lm-t thead{display:none}.lm-t tr{display:grid;padding-block:10px;border-bottom:1px solid var(--line)}
 .lm-t td{display:flow-root;border:0;padding:3px 0;padding-inline-start:7em;text-align:start}
 .lm-t td::before{content:attr(data-l);float:inline-start;width:6.5em;margin-inline-start:-7em;font-size:12px;color:var(--mute);padding-top:10px}
 .lm-t td:last-child{padding-inline-start:0}}
@media(max-width:420px){.lm-two{grid-template-columns:minmax(0,1fr)}}
@media print{
 body *{visibility:hidden}
 .lm-print,.lm-print *{visibility:visible}
 .lm-print{display:block;position:absolute;left:0;top:0;padding:24px}
 .lm-print .lm-out{width:360px}
}
`;
