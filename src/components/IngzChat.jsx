// Ingz — the customer service assistant on every page of ingredientz.co.
//
// Talks only to the `chat-agent` server function (it never touches a table).
// While chat_settings.test_mode is on, Ingz is hidden from the public: open any page
// with ?ingz=1 to see it on that browser (?ingz=0 hides it again).
//
// Behaviour (approved): greets once per visit ~1.5 s after load, settles into the
// corner after ~10 s, bobs and waves every ~20 s, big chat panel on click, live
// handoff form ("Chat live with sales" / "Just email me"), sits above the price ticker.
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

const API = "https://eytoryygkxjslfvsqanl.supabase.co/functions/v1/chat-agent";
const KEY = "ingz_chat_v1";
const DAY = 864e5;

const call = (body) =>
  fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then((r) => r.json())
    .catch(() => ({ error: "Connection problem. Please try again." }));

const load = () => {
  try { const v = JSON.parse(localStorage.getItem(KEY) || "null"); return v && Date.now() - v.ts < DAY ? v : null; } catch { return null; }
};
const save = (v) => { try { localStorage.setItem(KEY, JSON.stringify({ ...v, ts: Date.now() })); } catch { /* private mode */ } };

// ── The approved mascot: logo globe with a white smiling face ──────────────
let uid = 0;
const face = (cx, cy) => `<g class="iz-blink" style="transform-origin:${cx}px ${cy - 6}px"><ellipse cx="${cx - 14}" cy="${cy - 8}" rx="5.5" ry="7.5" fill="#0D1F3C"/><ellipse cx="${cx + 14}" cy="${cy - 8}" rx="5.5" ry="7.5" fill="#0D1F3C"/><circle cx="${cx - 12}" cy="${cy - 11}" r="2" fill="#fff"/><circle cx="${cx + 16}" cy="${cy - 11}" r="2" fill="#fff"/></g>
<circle cx="${cx - 25}" cy="${cy + 7}" r="6" fill="#f9a8a8" opacity=".6"/><circle cx="${cx + 25}" cy="${cy + 7}" r="6" fill="#f9a8a8" opacity=".6"/>
<path d="M${cx - 13} ${cy + 8} Q${cx} ${cy + 24} ${cx + 13} ${cy + 8}" stroke="#0D1F3C" stroke-width="3.8" fill="none" stroke-linecap="round"/>`;
const ingzSvg = () => {
  const u = ++uid;
  return `<svg viewBox="0 0 150 170" aria-hidden="true">
<defs><linearGradient id="izo${u}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3b2fa8"/><stop offset=".5" stop-color="#3b82c4"/><stop offset="1" stop-color="#3fe0ec"/></linearGradient><clipPath id="izc${u}"><circle cx="75" cy="82" r="53"/></clipPath></defs>
<path d="M24 112 Q12 126 18 142" stroke="#111827" stroke-width="7" fill="none" stroke-linecap="round"/>
<g class="iz-arm"><path d="M128 104 Q146 88 144 62" stroke="#111827" stroke-width="7" fill="none" stroke-linecap="round"/><circle cx="144" cy="57" r="8.5" fill="#111827"/></g>
<path d="M60 142 L58 158 M90 142 L92 158" stroke="#111827" stroke-width="7" stroke-linecap="round"/><ellipse cx="75" cy="162" rx="26" ry="4" fill="#0D1F3C" opacity=".12"/>
<circle cx="75" cy="82" r="56" fill="#fff" stroke="url(#izo${u})" stroke-width="3"/>
<g clip-path="url(#izc${u})"><rect x="19" y="26" width="112" height="112" fill="url(#izo${u})"/>
<path d="M30 50 C38 44 46 50 42 60 C36 66 28 62 30 50Z M116 40 C124 44 130 56 126 62 C118 60 114 50 116 40Z M24 98 C32 96 36 108 30 116 C24 112 22 104 24 98Z M112 104 C120 100 126 108 120 118 C112 120 108 112 112 104Z" fill="#fff" opacity=".9"/></g>
<path d="M12 56 C0 112 84 142 148 110" stroke="#111827" stroke-width="3.2" fill="none" stroke-linecap="round"/>
<g transform="translate(-4 -2)"><path d="M14 52 L40 34 L30 58 L24 50 Z" fill="#4ade80"/><path d="M24 50 L40 34 M20 47 L34 40" stroke="#16a34a" stroke-width="1.4"/><path d="M14 52 L24 50 L22 60Z" fill="#22c55e"/></g>
<circle cx="75" cy="80" r="35" fill="#fff"/><circle cx="52" cy="40" r="2.6" fill="#facc15"/><circle cx="118" cy="78" r="2.4" fill="#facc15"/><circle cx="40" cy="80" r="2.2" fill="#facc15"/>
${face(75, 84)}</svg>`;
};
const Mascot = ({ className }) => {
  const [svg] = useState(ingzSvg);
  return <div className={className} dangerouslySetInnerHTML={{ __html: svg }} />;
};

const CSS = `
.iz-vv{position:fixed;left:0;top:0;transform-origin:0 0;pointer-events:none;z-index:998}
.iz-vv.open{z-index:1001}
.iz{position:absolute;right:calc(36px + env(safe-area-inset-right));bottom:calc(56px + env(safe-area-inset-bottom));display:flex;align-items:flex-end;gap:10px;pointer-events:none;font-family:'DM Sans',sans-serif}
.iz>*{pointer-events:auto}
.iz-say{background:#fff;border:1px solid #e2e8f0;border-radius:18px 18px 4px 18px;box-shadow:0 14px 40px rgba(13,31,60,.18);padding:16px 18px;width:300px;max-width:calc(100% - 170px);margin-bottom:170px;opacity:0;transform:translateY(10px) scale(.96);transform-origin:bottom right;transition:all .35s ease;position:relative}
.iz.greet .iz-say{opacity:1;transform:none}
.iz.mini .iz-say{display:none}
.iz-say h3{margin:0 0 4px;font-size:17px;color:#0D1F3C}
.iz-say p{margin:0 0 12px;font-size:14px;color:#64748b;line-height:1.45}
.iz-x{position:absolute;top:8px;right:10px;border:0;background:none;font-size:18px;color:#64748b;cursor:pointer}
.iz-chips{display:flex;flex-wrap:wrap;gap:6px}
.iz-chips button{font:600 13px 'DM Sans',sans-serif;border:1px solid #e2e8f0;background:#fff;color:#0D1F3C;border-radius:20px;padding:7px 12px;cursor:pointer;min-height:36px}
.iz-chips button:hover{border-color:#0EA5A0;color:#0EA5A0}
.iz-chips button.p{background:#0EA5A0;border-color:#0EA5A0;color:#fff}
.iz-wrap{position:relative;text-align:center}
.iz-body{width:230px;height:260px;cursor:pointer;transform:translateX(280px);transition:transform .6s cubic-bezier(.2,1.3,.4,1),width .4s,height .4s;filter:drop-shadow(0 10px 18px rgba(13,31,60,.25));background:none;border:0;padding:0;display:block}
.iz.in .iz-body{transform:none}
.iz.mini .iz-body{width:130px;height:147px}
.iz-body svg{width:100%;height:100%;overflow:visible}
.iz.mini .iz-body svg{animation:izbob 3.2s ease-in-out infinite}
@keyframes izbob{50%{transform:translateY(-6px)}}
.iz-arm{transform-origin:128px 104px}
.iz.greet .iz-arm,.iz.wave .iz-arm{animation:izwave .5s ease-in-out 4 alternate}
@keyframes izwave{from{transform:rotate(-8deg)}to{transform:rotate(28deg)}}
.iz-blink{animation:izblink 4s infinite}
@keyframes izblink{0%,94%,100%{transform:scaleY(1)}97%{transform:scaleY(.1)}}
.iz-name{display:none;font-size:12px;font-weight:700;color:#0D1F3C;margin-top:-4px}
.iz.mini .iz-name{display:block}
.iz-dot{position:absolute;right:4px;top:4px;width:16px;height:16px;border-radius:50%;background:#2dd4bf;border:2px solid #fff;display:none}
.iz.mini .iz-dot{display:block}
.izp{position:absolute;pointer-events:auto;right:24px;bottom:calc(56px + env(safe-area-inset-bottom));width:440px;max-width:calc(100% - 24px);height:min(680px,calc(100% - 120px));background:#fff;border-radius:20px;box-shadow:0 24px 70px rgba(13,31,60,.32);display:flex;flex-direction:column;overflow:hidden;z-index:1001;font-family:'DM Sans',sans-serif}
.izp-h{background:#0D1F3C;color:#fff;padding:12px 14px;display:flex;align-items:center;gap:10px}
.izp-face{width:48px;height:54px;flex:none}.izp-face svg{width:100%;height:100%}
.izp-h b{display:block;font-size:15px}.izp-h small{color:#2dd4bf;font-size:12.5px}
.izp-h button{margin-left:auto;background:none;border:0;color:#fff;font-size:24px;cursor:pointer;min-width:44px;min-height:44px}
.izp-m{flex:1;overflow-y:auto;padding:14px;background:#f8fafc}
.izm{max-width:86%;padding:10px 13px;border-radius:14px;margin-bottom:10px;font-size:14.5px;line-height:1.45;white-space:pre-wrap;word-wrap:break-word}
.izm.ai{background:#fff;border:1px solid #e2e8f0;border-bottom-left-radius:4px}
.izm.team{background:#f0fdfa;border:1px solid #99f6e4;border-bottom-left-radius:4px}
.izm.visitor{background:#0D1F3C;color:#fff;margin-left:auto;border-bottom-right-radius:4px}
.izm .who{font-size:12px;font-weight:700;color:#64748b;margin-bottom:2px}
.izm-sys{text-align:center;font-size:12.5px;color:#64748b;margin:6px 0 10px}
.iz-typing i{display:inline-block;width:6px;height:6px;background:#94a3b8;border-radius:50%;margin:0 2px;animation:izt 1s infinite}
.iz-typing i:nth-child(2){animation-delay:.15s}.iz-typing i:nth-child(3){animation-delay:.3s}
@keyframes izt{0%,60%,100%{opacity:.3}30%{opacity:1}}
.izf{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:12px;margin-bottom:10px}
.izf label{display:block;font-size:12px;font-weight:700;color:#64748b;margin:8px 0 3px}
.izf input{width:100%;box-sizing:border-box;padding:9px 10px;border:1px solid #e2e8f0;border-radius:8px;font:16px 'DM Sans',sans-serif}
.izf .row{display:flex;gap:8px;margin-top:12px}
.izf button{flex:1;padding:11px;border-radius:9px;font:700 14px 'DM Sans',sans-serif;cursor:pointer;min-height:44px}
.izf .go{background:#0EA5A0;color:#fff;border:0}.izf .alt{background:#fff;color:#0D1F3C;border:1px solid #e2e8f0}
.izf .err{color:#b91c1c;font-size:13px;margin-top:8px}
.izp-i{display:flex;gap:8px;padding:10px;border-top:1px solid #e2e8f0}
.izp-i input{flex:1;border:1px solid #e2e8f0;border-radius:22px;padding:10px 14px;font:16px 'DM Sans',sans-serif;min-width:0}
.izp-i button{width:44px;height:44px;border-radius:50%;border:0;background:#0EA5A0;color:#fff;cursor:pointer;font-size:16px}
.izp-foot{text-align:center;font-size:11px;color:#94a3b8;padding:0 10px 8px}
.iz-m .iz{right:calc(16px + env(safe-area-inset-right))}
.iz-m .iz-say{width:210px;max-width:calc(100% - 160px);margin-bottom:120px;padding:12px 14px}
.iz-m .iz-say p{font-size:13.5px;margin-bottom:10px}
.iz-m .iz-chips button:not(.p){display:none}
.iz-m .iz-body{width:130px;height:147px}.iz-m .iz.mini .iz-body{width:112px;height:127px}
.iz-m .izp{left:0;right:0;top:0;bottom:0;width:100%;max-width:100%;height:100%;border-radius:0;padding-bottom:env(safe-area-inset-bottom);box-sizing:border-box}
@media (prefers-reduced-motion:reduce){.iz *,.izp *{animation:none!important;transition:none!important}}
`;

export function IngzChat() {
  const location = useLocation();
  const [enabled, setEnabled] = useState(false);
  const [liveChat, setLiveChat] = useState(false); // true once the CRM Live Chat screen is switched on
  const [phase, setPhase] = useState("hidden"); // hidden | greet | mini
  const [wave, setWave] = useState(false);
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState([]);
  const [token, setToken] = useState(null);
  const [status, setStatus] = useState("ai");
  const [rep, setRep] = useState(null);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [offer, setOffer] = useState(false);
  const [form, setForm] = useState(null); // null | {email, product, quantity, err, sending}
  const [intro, setIntro] = useState(null); // null | {name, company, err, sending, pending}
  const [who, setWho] = useState(null);     // { name, company } once the visitor has introduced themselves
  const [product, setProduct] = useState("");
  const [vv, setVv] = useState(null); // the part of the page the visitor actually sees
  const listRef = useRef(null);
  const lastId = useRef(0);

  // Visibility: in test mode only browsers opened with ?ingz=1 see Ingz.
  useEffect(() => {
    const q = new URLSearchParams(location.search).get("ingz");
    try { if (q === "1") localStorage.setItem("ingz_preview", "1"); if (q === "0") localStorage.removeItem("ingz_preview"); } catch { /* ignore */ }
    let preview = false;
    try { preview = localStorage.getItem("ingz_preview") === "1"; } catch { /* ignore */ }
    call({ action: "config" }).then((c) => { setEnabled(!c.error && (!c.test_mode || preview)); setLiveChat(!!c.live_chat); });
  }, [location.search]);

  // Anchor Ingz to the visible screen, not the page layout. On phones the site's layout is
  // wider than the screen, so plain right/bottom pinning would push Ingz off-screen or shrink it.
  useEffect(() => {
    const v = window.visualViewport;
    const f = () => setVv(v
      ? { x: v.offsetLeft, y: v.offsetTop, w: v.width, h: v.height, s: v.scale || 1 }
      : { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight, s: 1 });
    f();
    v?.addEventListener("resize", f); v?.addEventListener("scroll", f); window.addEventListener("resize", f);
    return () => { v?.removeEventListener("resize", f); v?.removeEventListener("scroll", f); window.removeEventListener("resize", f); };
  }, []);

  // Restore a chat from the last 24 hours on this browser.
  useEffect(() => {
    const v = load();
    if (v?.token) {
      setToken(v.token); setMsgs(v.msgs || []); setStatus(v.status || "ai"); setOffer(!!v.offer); setWho(v.who || null);
      lastId.current = Math.max(0, ...(v.msgs || []).map((m) => m.id || 0));
    }
  }, []);
  useEffect(() => { if (token) save({ token, msgs: msgs.slice(-60), status, offer, who }); }, [token, msgs, status, offer, who]);

  // Product pages: Ingz knows which product the visitor is looking at.
  useEffect(() => {
    setProduct("");
    if (!location.pathname.startsWith("/products/")) return;
    const t = setTimeout(() => setProduct((document.querySelector("main h1")?.textContent || "").trim().slice(0, 120)), 900);
    return () => clearTimeout(t);
  }, [location.pathname]);

  // Greeting once per visit, then settle in the corner.
  useEffect(() => {
    if (!enabled) return;
    let greeted = false;
    try { greeted = sessionStorage.getItem("ingz_greeted") === "1"; } catch { /* ignore */ }
    if (greeted) { setPhase("mini"); return; }
    const t1 = setTimeout(() => setPhase("greet"), 1500);
    const t2 = setTimeout(() => { setPhase("mini"); try { sessionStorage.setItem("ingz_greeted", "1"); } catch { /* ignore */ } }, 11500);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [enabled]);

  // A friendly wave every ~20 s while settled.
  useEffect(() => {
    if (phase !== "mini" || open) return;
    const t = setInterval(() => { setWave(true); setTimeout(() => setWave(false), 2200); }, 20000);
    return () => clearInterval(t);
  }, [phase, open]);

  // While waiting for or talking to a person, check for new messages.
  useEffect(() => {
    if (!token || !["waiting", "live", "email_fallback"].includes(status)) return;
    const every = status === "email_fallback" ? 15000 : 3000;
    const t = setInterval(async () => {
      const r = await call({ action: "poll", token, after_id: lastId.current });
      if (r.error) return;
      if (r.messages?.length) {
        lastId.current = Math.max(lastId.current, ...r.messages.map((m) => m.id));
        setMsgs((p) => [...p, ...r.messages.filter((m) => !p.some((x) => x.id === m.id))]);
      }
      if (r.status && r.status !== status) setStatus(r.status);
      if (r.joined_by) setRep(r.joined_by);
    }, every);
    return () => clearInterval(t);
  }, [token, status]);

  useEffect(() => { listRef.current?.scrollTo(0, listRef.current.scrollHeight); }, [msgs, busy, form, intro]);

  const add = (list) => {
    lastId.current = Math.max(lastId.current, ...list.map((m) => m.id || 0));
    setMsgs((p) => [...p, ...list]);
  };

  // Every chat starts with the visitor's name and company — nothing (no price) is shared before that.
  function openPanel(first) {
    setOpen(true); setPhase("mini");
    try { sessionStorage.setItem("ingz_greeted", "1"); } catch { /* ignore */ }
    if (token) { runPending(first, token); return; }
    setIntro((p) => p ? { ...p, pending: first ?? p.pending } : { name: "", company: "", err: "", sending: false, pending: first });
  }

  function runPending(first, tk) {
    if (first === "live") startForm();
    else if (first) send(first, tk);
  }

  async function submitIntro() {
    if (!intro || intro.sending) return;
    const name = intro.name.trim(), company = intro.company.trim();
    if (name.length < 2 || company.length < 2) { setIntro({ ...intro, err: "Please add your name and company." }); return; }
    setIntro({ ...intro, sending: true, err: "" });
    const r = await call({ action: "start", page_url: window.location.href.slice(0, 300), product: product || undefined, name, company });
    if (r.error || !r.token) { setIntro({ ...intro, sending: false, err: r.error || "Please try again." }); return; }
    const pending = intro.pending;
    setIntro(null); setWho({ name, company }); setToken(r.token); add(r.messages || []);
    runPending(pending, r.token);
  }

  async function send(value, tk = token) {
    const t = (value ?? text).trim();
    if (!t || busy || !tk) return;
    setText("");
    add([{ id: 0, sender: "visitor", body: t }]);
    setBusy(true);
    const r = await call({ action: "message", token: tk, text: t });
    setBusy(false);
    if (r.error) { add([{ id: 0, sender: "ai", body: r.error }]); return; }
    if (r.messages?.length) add(r.messages);
    if (r.offer_live) setOffer(true);
    if (r.status) setStatus(r.status);
  }

  function startForm() {
    setOffer(false);
    setForm({ email: "", product: product || "", quantity: "", err: "", sending: false });
  }

  async function submitForm(mode) {
    if (!form || form.sending) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) {
      setForm({ ...form, err: "Please add a valid work email." }); return;
    }
    setForm({ ...form, sending: true, err: "" });
    const r = await call({ action: "connect", token, mode, name: who?.name, company: who?.company, email: form.email, product: form.product, quantity: form.quantity });
    if (r.error) { setForm({ ...form, sending: false, err: r.error }); return; }
    setForm(null);
    add([{ id: 0, sender: "visitor", body: mode === "live" && liveChat ? "Chat live with sales" : "Please have your sales team contact me" }, ...(r.messages || [])]);
    if (r.status) setStatus(r.status);
  }

  if (!enabled || !vv) return null;
  // Frame = the visible screen, in on-screen pixels (undoing any page zoom), so Ingz is always full size.
  const frame = {
    width: vv.w * vv.s, height: vv.h * vv.s,
    transform: `translate(${vv.x}px, ${vv.y}px) scale(${1 / vv.s})`,
  };
  const mobile = vv.w * vv.s < 600;

  const header = status === "live" && rep
    ? { name: `${rep} · Ingredientz Sales`, sub: "● Live with a sales rep" }
    : status === "waiting"
      ? { name: "Ingz · Ingredientz Assistant", sub: "● Finding a sales rep for you…" }
      : { name: "Ingz · Ingredientz Assistant", sub: "● Online · AI, with a real team behind me" };
  const canConnect = !["waiting", "live"].includes(status);
  const greetText = product
    ? `Looking at ${product}? I can share a price range, help with the COA or spec sheet, or connect you with our sales team.`
    : "Your ingredient assistant. Looking for a spec, a price range or a sample?";

  return (
    <div className={`iz-vv${open ? " open" : ""}${mobile ? " iz-m" : ""}`} style={frame}>
      <style>{CSS}</style>
      {!open && (
        <div className={`iz ${phase === "greet" ? "in greet" : phase === "mini" ? "in mini" : ""} ${wave ? "wave" : ""}`}>
          <div className="iz-say" role="dialog" aria-label="Ingz greeting">
            <button className="iz-x" aria-label="Close greeting" onClick={() => setPhase("mini")}>×</button>
            <h3>Hi, I'm Ingz! 👋</h3>
            <p>{greetText}</p>
            <div className="iz-chips">
              <button onClick={() => openPanel("I'm looking for an ingredient")}>Find an ingredient</button>
              <button onClick={() => openPanel("I'd like to request a sample")}>Request a sample</button>
              <button className="p" onClick={() => openPanel("live")}>{liveChat ? "Chat live with sales" : "Talk to sales"}</button>
            </div>
          </div>
          <div className="iz-wrap">
            <button className="iz-body" aria-label="Open chat with Ingz" onClick={() => openPanel()}>
              <Mascot className="iz-svg" />
            </button>
            <span className="iz-dot" />
            <div className="iz-name">Ingz</div>
          </div>
        </div>
      )}

      {open && (
        <div className="izp" role="dialog" aria-label="Chat with Ingz">
          <div className="izp-h">
            <Mascot className="izp-face" />
            <div><b>{header.name}</b><small>{header.sub}</small></div>
            <button aria-label="Close chat" onClick={() => setOpen(false)}>×</button>
          </div>
          <div className="izp-m" ref={listRef}>
            {msgs.map((m, i) =>
              m.sender === "system"
                ? <div key={i} className="izm-sys">{m.body}</div>
                : <div key={i} className={`izm ${m.sender === "team" ? "team" : m.sender}`}>
                    {m.sender === "team" && <div className="who">{m.sender_name || "Ingredientz Sales"}</div>}
                    {m.body}
                  </div>
            )}
            {intro && (
              <div className="izf">
                <div style={{ fontSize: 15, color: "#0D1F3C", fontWeight: 700 }}>Hi, I'm Ingz! 👋</div>
                <div style={{ fontSize: 14, color: "#64748b", marginTop: 4 }}>Before we start, may I have your name and company?</div>
                <label htmlFor="izi-name">Your name</label>
                <input id="izi-name" autoComplete="name" value={intro.name} onChange={(e) => setIntro({ ...intro, name: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") submitIntro(); }} />
                <label htmlFor="izi-co">Company</label>
                <input id="izi-co" autoComplete="organization" value={intro.company} onChange={(e) => setIntro({ ...intro, company: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") submitIntro(); }} />
                {intro.err && <div className="err">{intro.err}</div>}
                <div className="row"><button className="go" disabled={intro.sending} onClick={submitIntro}>{intro.sending ? "Starting…" : "Start chat"}</button></div>
              </div>
            )}
            {busy && <div className="izm ai"><span className="iz-typing"><i /><i /><i /></span></div>}
            {form && (
              <div className="izf">
                <div style={{ fontSize: 14, color: "#0D1F3C", fontWeight: 600 }}>Where should our sales team reach you{who ? `, ${who.name.split(" ")[0]}` : ""}?</div>
                <label htmlFor="izf-em">Work email</label>
                <input id="izf-em" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                <label htmlFor="izf-pr">Product</label>
                <input id="izf-pr" value={form.product} onChange={(e) => setForm({ ...form, product: e.target.value })} />
                <label htmlFor="izf-q">Quantity (optional)</label>
                <input id="izf-q" placeholder="e.g. 500 kg" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
                {form.err && <div className="err">{form.err}</div>}
                {liveChat ? (
                  <div className="row">
                    <button className="go" disabled={form.sending} onClick={() => submitForm("live")}>{form.sending ? "Connecting…" : "Chat live now"}</button>
                    <button className="alt" disabled={form.sending} onClick={() => submitForm("save")}>Just email me</button>
                  </div>
                ) : (
                  <div className="row">
                    <button className="go" disabled={form.sending} onClick={() => submitForm("save")}>{form.sending ? "Sending…" : "Send to our sales team"}</button>
                  </div>
                )}
              </div>
            )}
            {!form && offer && canConnect && (
              <div className="iz-chips" style={{ margin: "2px 0 10px" }}>
                <button className="p" onClick={startForm}>{liveChat ? "Chat live with sales" : "Talk to our sales team"}</button>
              </div>
            )}
          </div>
          <div className="izp-i">
            <input
              placeholder={status === "live" ? `Message ${rep || "our team"}…` : "Ask Ingz about an ingredient…"}
              value={text} maxLength={1000} disabled={!token}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") send(); }}
              aria-label="Your message"
            />
            <button aria-label="Send" disabled={!token} onClick={() => send()}>➤</button>
          </div>
          <div className="izp-foot">AI assistant · price figures are indicative ranges, not quotes</div>
        </div>
      )}
    </div>
  );
}
