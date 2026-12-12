import { useState, useEffect } from "react";
import { supabase } from "../lib/supabase.js";

// Market price ticker — fixed bar at the bottom of every page.
// Replaces the old ReadyStockTicker.
// Data (Enquiry CRM Supabase project):
//   • public_ready_stock()  → new Ready Stock list (shown first, green IN STOCK tag)
//   • price_board           → indicative price ranges + trend, rebuilt nightly
// Only masked ranges are public; supplier costs and quoted prices never reach the site.

const fmt = (n) => (Number(n) % 1 ? Number(n).toFixed(1) : String(Number(n)));
const ARROW = { up: ["▲", "#4ade80"], down: ["▼", "#f87171"], flat: ["■", "#94a3b8"] };
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const CSS = `
.pt-bar{position:fixed;left:0;right:0;bottom:0;height:44px;background:#0D1F3C;color:#fff;display:flex;align-items:stretch;border-top:1px solid rgba(14,165,160,.3);box-shadow:0 -4px 20px rgba(0,0,0,.3);z-index:999}
.pt-label{background:#0EA5A0;font-size:11px;font-weight:700;letter-spacing:1px;padding:0 14px;display:flex;align-items:center;white-space:nowrap;flex-shrink:0}
.pt-vp{overflow:hidden;flex:1;display:flex}
.pt-rail{display:flex;width:max-content;align-items:stretch;animation:ptRun var(--pt-dur,150s) linear infinite}
.pt-bar:hover .pt-rail,.pt-bar:focus-within .pt-rail{animation-play-state:paused}
@keyframes ptRun{to{transform:translateX(-50%)}}
.pt-it{all:unset;cursor:pointer;display:flex;gap:8px;align-items:center;padding:0 18px;font-size:13px;font-weight:500;white-space:nowrap;border-right:1px solid rgba(255,255,255,.08);color:#fff}
.pt-it:hover,.pt-it:focus-visible{background:rgba(255,255,255,.07)}
.pt-rng{color:#2dd4bf;font-weight:700}
.pt-st{background:#22c55e;color:#052e16;font-size:11px;font-weight:700;padding:2px 7px;border-radius:4px}
.pt-cta{all:unset;cursor:pointer;background:#1877F2;color:#fff;font-size:12px;font-weight:700;padding:0 16px;display:flex;align-items:center;white-space:nowrap;flex-shrink:0}
.pt-back{position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:1000;display:flex;align-items:center;justify-content:center;padding:16px}
.pt-box{background:#fff;color:#0f172a;border-radius:14px;overflow:hidden;width:100%;max-width:420px}
.pt-head{background:#0D1F3C;color:#fff;padding:18px 20px;border-bottom:3px solid #0EA5A0}
.pt-head h3{margin:0;font-size:19px}
.pt-head p{margin:4px 0 0;color:#2dd4bf;font-weight:700;font-size:14px}
.pt-form{padding:18px 20px;display:grid;gap:10px}
.pt-form input{font-size:16px;padding:11px 12px;border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc;color:#0f172a}
.pt-form input:focus{outline:2px solid #0EA5A0;outline-offset:1px}
.pt-row{display:flex;gap:10px}.pt-row>*{flex:1}
.pt-btn{min-height:44px;border-radius:8px;font-size:15px;font-weight:700;border:0}
.pt-go{background:#1877F2;color:#fff}.pt-x{background:transparent;color:#0f172a;border:1px solid #cbd5e1}
.pt-small{font-size:13px;color:#64748b}
.pt-ok{padding:24px 20px;text-align:center}
.pt-err{color:#ef4444;font-size:13px}
@media(max-width:700px){.pt-label{font-size:0;padding:0 12px}.pt-label::after{content:"$";font-size:15px}.pt-cta{display:none}}
@media(prefers-reduced-motion:reduce){.pt-rail{animation:none}.pt-vp{overflow-x:auto}}
`;

export function PriceTicker() {
  const [stock, setStock] = useState([]);
  const [prices, setPrices] = useState([]);
  const [pick, setPick] = useState(null); // { name, line, kind }
  const [form, setForm] = useState({ name: "", company: "", email: "", qty: "" });
  const [state, setState] = useState(""); // "", "busy", "done", "err"
  const [ref, setRef] = useState("");

  useEffect(() => {
    supabase.rpc("public_ready_stock").then(({ data }) => setStock(data || []));
    supabase
      .from("price_board")
      .select("product_name,unit,low_usd,high_usd,trend")
      .eq("visible", true)
      .order("product_name")
      .then(({ data }) => setPrices(data || []));
  }, []);

  const items = [
    ...stock.map((s) => ({
      kind: "stock",
      name: s.grade ? `${s.product} ${s.grade}` : s.product,
      text: `${Number(s.quantity).toLocaleString()} ${s.unit || "kg"}${s.warehouse ? " · " + s.warehouse : ""}`,
    })),
    ...prices.map((p) => ({
      kind: "price",
      name: p.product_name,
      unit: p.unit || "kg",
      text: `$${fmt(p.low_usd)}–${fmt(p.high_usd)}`,
      trend: p.trend,
    })),
  ];

  if (!items.length) return null;

  function open(it) {
    setPick(
      it
        ? {
            name: it.name,
            kind: it.kind,
            line: it.kind === "stock" ? `In stock: ${it.text}` : `Indicative USD ${it.text.slice(1)} per ${it.unit}`,
          }
        : { name: "Request a quote", kind: "any", line: "Any product, any quantity" }
    );
    setState("");
    setRef("");
  }

  async function send(e) {
    e.preventDefault();
    setState("busy");
    const product = pick.kind === "any" ? "" : pick.name;
    try {
      const { data, error } = await supabase
        .from("enquiries")
        .insert({
          customer_name: form.company,
          contact_person: form.name,
          email: form.email,
          customer_email: form.email,
          products: product ? [{ name: product, qty: "", unit: "kg" }] : [],
          source: "Price Ticker",
          stage: "New Enquiry",
          priority: "Medium",
          enquiry_date: today(),
          notes: `Price Ticker · ${pick.name} · ${pick.line}${form.qty ? " · Customer note: " + form.qty : ""}`,
        })
        .select("id, quarter_ref")
        .single();
      if (error) throw error;
      setRef(data?.quarter_ref ? `ENQ-${data.id} · ${data.quarter_ref}` : `ENQ-${data.id}`);
      setState("done");
    } catch {
      setState("err");
    }
  }

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const row = (pre) => items.map((it, i) => (
    <button key={pre + i} className="pt-it" onClick={() => open(it)}>
      {it.kind === "stock" && <span className="pt-st">IN STOCK</span>}
      {it.name}
      <span className="pt-rng">{it.text}</span>
      {it.trend && ARROW[it.trend] && (
        <span style={{ color: ARROW[it.trend][1] }} aria-label={`trend ${it.trend}`}>
          {ARROW[it.trend][0]}
        </span>
      )}
    </button>
  ));

  return (
    <>
      <style>{CSS}</style>
      <div className="pt-bar" aria-label="Market price ticker">
        <div className="pt-label">MARKET PRICES · USD/kg</div>
        <div className="pt-vp">
          <div className="pt-rail" style={{ "--pt-dur": `${Math.max(items.length * 4, 40)}s` }}>
            {row("a")}
            {row("b")}
          </div>
        </div>
        <button className="pt-cta" onClick={() => open(null)}>Request a quote →</button>
      </div>
      <div style={{ height: 44 }} />

      {pick && (
        <div className="pt-back" onClick={(e) => e.target === e.currentTarget && setPick(null)}>
          <div className="pt-box" role="dialog" aria-modal="true">
            <div className="pt-head">
              <h3>{pick.name}</h3>
              <p>{pick.line}</p>
            </div>
            {state === "done" ? (
              <div className="pt-ok">
                <strong>Thank you — request received.</strong>
                <p className="pt-small">Reference {ref}. Our team will send a firm quote shortly.</p>
                <button className="pt-btn pt-x" style={{ marginTop: 14, padding: "0 24px" }} onClick={() => setPick(null)}>Close</button>
              </div>
            ) : (
              <form className="pt-form" onSubmit={send}>
                <span className="pt-small">Get a firm quote for your quantity and destination.</span>
                <input required placeholder="Your name" value={form.name} onChange={set("name")} autoComplete="name" />
                <input required placeholder="Company" value={form.company} onChange={set("company")} autoComplete="organization" />
                <input required type="email" placeholder="Work email" value={form.email} onChange={set("email")} autoComplete="email" />
                <input placeholder="Quantity (kg) and delivery city" value={form.qty} onChange={set("qty")} />
                {state === "err" && <span className="pt-err">Could not send. Please try again or email sales@ingredientz.co.</span>}
                <span className="pt-small">Indicative range. Final price depends on quantity, origin, specs and date.</span>
                <div className="pt-row">
                  <button type="button" className="pt-btn pt-x" onClick={() => setPick(null)}>Close</button>
                  <button className="pt-btn pt-go" disabled={state === "busy"}>{state === "busy" ? "Sending…" : "Get firm quote"}</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
