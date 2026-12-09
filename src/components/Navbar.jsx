import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase.js";
const LANGS = ["EN","FR","DE","ES"];
const T = {
  EN: { ingredients:"Ingredients", products:"Products", categories:"Categories", about:"About", contact:"Contact", blog:"Blog", login:"Login", quote:"Request Quote", supplier:"Become a supplier", formula:"Label to Ingredients" },
  FR: { ingredients:"Ingrédients", products:"Produits", categories:"Catégories", about:"À propos", contact:"Contact", blog:"Blog", login:"Connexion", quote:"Demander un devis", supplier:"Devenir fournisseur", formula:"Étiquette vers Ingrédients" },
  DE: { ingredients:"Inhaltsstoffe", products:"Produkte", categories:"Kategorien", about:"Über uns", contact:"Kontakt", blog:"Blog", login:"Anmelden", quote:"Angebot anfordern", supplier:"Lieferant werden", formula:"Etikett zu Zutaten" },
  ES: { ingredients:"Ingredientes", products:"Productos", categories:"Categorías", about:"Acerca de", contact:"Contacto", blog:"Blog", login:"Iniciar sesión", quote:"Solicitar cotización", supplier:"Ser proveedor", formula:"Etiqueta a Ingredientes" },
};
// Maps the current site language to the correct static ingredients hub URL.
// EN -> /ingredients, others -> /<lang>/ingredients
const INGREDIENTS_HREF = { EN:"/ingredients", FR:"/fr/ingredients", DE:"/de/ingredients", ES:"/es/ingredients" };
export function Navbar({ lang, setLang, cartCount }) {
  const [showLogin, setShowLogin] = useState(false);
  const t = T[lang] || T.EN;
  const ingredientsHref = INGREDIENTS_HREF[lang] || INGREDIENTS_HREF.EN;
  return (
    <>
      {/* Language bar */}
      <div style={{ background:"#0D1F3C", borderBottom:"1px solid rgba(255,255,255,0.06)", padding:"5px 0" }}>
        <div className="container" style={{ display:"flex", justifyContent:"flex-end", alignItems:"center", gap:4 }}>
          {LANGS.map((l,i) => (
            <span key={l} style={{ display:"flex", alignItems:"center", gap:4 }}>
              {i>0 && <span style={{ color:"rgba(255,255,255,0.15)", fontSize:10 }}>|</span>}
              <button onClick={()=>setLang(l)} style={{ background:lang===l?"rgba(255,255,255,0.12)":"none", border:"none", color:lang===l?"white":"rgba(255,255,255,0.4)", fontSize:10, fontWeight:lang===l?500:400, padding:"2px 8px", borderRadius:3, cursor:"pointer", letterSpacing:1 }}>{l}</button>
            </span>
          ))}
        </div>
      </div>
      {/* Main nav */}
      <nav style={{ background:"white", borderBottom:"1px solid #e2e8f0", position:"sticky", top:0, zIndex:100, boxShadow:"0 1px 3px rgba(0,0,0,0.04)" }}>
        <div className="container" style={{ height:64, display:"flex", alignItems:"center", gap:24 }}>
          <Link to="/" style={{ display:"flex", alignItems:"center", flexShrink:0 }}>
            <img src="/logo.png" alt="Ingredientz" style={{ height:36, width:"auto", objectFit:"contain" }}/>
          </Link>
          <div style={{ display:"flex", gap:2, marginLeft:8 }}>
            {/* Ingredients is a STATIC page (not a React route) — must use a plain <a> so the
                browser does a full server navigation and hits the Amplify rewrite rule. */}
            <a href={ingredientsHref} style={{ color:"#64748b", fontSize:13, padding:"6px 12px", borderRadius:6, textDecoration:"none" }}
              onMouseEnter={e=>{e.target.style.color="#0D1F3C";e.target.style.background="#f8fafc";}}
              onMouseLeave={e=>{e.target.style.color="#64748b";e.target.style.background="transparent";}}>
              {t.ingredients}
            </a>
            {/* These are real React routes — keep as <Link> for client-side routing. */}
            {[["products","/products"],["categories","/categories"],["about","/about"],["contact","/contact"],["blog","/blog"]].map(([key,href])=>(
              <Link key={key} to={href} style={{ color:"#64748b", fontSize:13, padding:"6px 12px", borderRadius:6, textDecoration:"none" }}
                onMouseEnter={e=>{e.target.style.color="#0D1F3C";e.target.style.background="#f8fafc";}}
                onMouseLeave={e=>{e.target.style.color="#64748b";e.target.style.background="transparent";}}>
                {t[key]}
              </Link>
            ))}
            {/* Formula tool — highlighted in teal so it stands out as a feature */}
            <Link to="/formula" style={{ color:"#0EA5A0", fontSize:13, fontWeight:600, padding:"6px 12px", borderRadius:6, textDecoration:"none" }}
              onMouseEnter={e=>{e.target.style.color="#0b8a86";e.target.style.background="#f0fdfa";}}
              onMouseLeave={e=>{e.target.style.color="#0EA5A0";e.target.style.background="transparent";}}>
              {t.formula || "Label to Ingredients"}
            </Link>
            <Link to="/costing" style={{ color:"#0EA5A0", fontSize:13, fontWeight:700, padding:"6px 4px", borderRadius:6, textDecoration:"none", display:"inline-flex", alignItems:"center", gap:6, whiteSpace:"nowrap" }}>
              Costing <span style={{ background:"#f4c542", color:"#1b1b1b", fontSize:10, fontWeight:700, borderRadius:999, padding:"1px 6px" }}>NEW</span>
            </Link>
          </div>
          <div style={{ marginLeft:"auto", display:"flex", gap:8, alignItems:"center" }}>
            {cartCount>0&&(
              <Link to="/enquiry" style={{ display:"flex", alignItems:"center", gap:6, background:"#EEF4FF", color:"#1877F2", borderRadius:20, padding:"5px 12px", fontSize:11, fontWeight:600, textDecoration:"none" }}>
                <span style={{ background:"#1877F2", color:"white", borderRadius:"50%", width:18, height:18, display:"flex", alignItems:"center", justifyContent:"center", fontSize:10 }}>{cartCount}</span>
                View Enquiry
              </Link>
            )}
            {/* Supplier entry point — first-time suppliers apply here */}
            <Link to="/supplier" style={{ color:"#0EA5A0", fontSize:12, fontWeight:600, textDecoration:"none", padding:"7px 10px", whiteSpace:"nowrap" }}
              onMouseEnter={e=>e.target.style.color="#0b8a86"}
              onMouseLeave={e=>e.target.style.color="#0EA5A0"}>
              {t.supplier}
            </Link>
            <button onClick={()=>setShowLogin(true)} style={{ background:"none", border:"1px solid #e2e8f0", color:"#0D1F3C", borderRadius:6, padding:"7px 16px", fontSize:12, cursor:"pointer" }}>{t.login}</button>
            <Link to="/enquiry">
              <button style={{ background:"#0D1F3C", border:"none", color:"white", borderRadius:6, padding:"8px 18px", fontSize:12, fontWeight:500, cursor:"pointer" }}>{t.quote}</button>
            </Link>
          </div>
        </div>
      </nav>
      {showLogin&&<LoginModal onClose={()=>setShowLogin(false)}/>}
    </>
  );
}

/* ─────────────────────────────────────────────────────────────────────────────
   LoginModal

   One login for everyone. Many of our customers are CDMOs and distributors who
   both buy and sell, so the account is not either/or — a company can hold a
   supplier record, a customer record, or both, and the same person reaches
   whichever exist.

   Where they land:
     supplier only        → /supplier
     buyer, or both       → /account
     neither, first visit → ask, then route by the same rule

   The old version queried `suppliers` first and returned immediately on a hit,
   which meant a CDMO with a supplier record could never reach the buyer side —
   the buyer branch below it was unreachable. Both tables are now checked
   together and the decision is made once, from everything we know.

   `redirectTo` is honoured only when the person actually holds that role, so a
   link from the supplier portal still lands on the supplier portal.
   ────────────────────────────────────────────────────────────────────────── */
export function LoginModal({ onClose, redirectTo }) {
  const [email,setEmail]=useState("");
  const [otp,setOtp]=useState("");
  const [step,setStep]=useState("email");
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const navigate=useNavigate();

  async function sendOtp(){
    if(!email.trim()){setError("Enter your email");return;}
    setLoading(true);setError("");
    try{
      const {error}=await supabase.auth.signInWithOtp({email:email.trim(),options:{shouldCreateUser:true}});
      if(error)throw error;
      setStep("otp");
    }catch(e){setError(e.message);}
    finally{setLoading(false);}
  }

  function finish(dest){ setStep("done"); setTimeout(()=>{ onClose(); navigate(dest); }, 1000); }

  // Buyers and dual-role companies start on the buyer side; suppliers who only
  // supply go to the portal. Both sides cross-link, so nobody is stuck.
  function destinationFor({ isSupplier, isBuyer }) {
    if (redirectTo === "/supplier" && isSupplier) return "/supplier";
    if (isBuyer) return "/account";
    if (isSupplier) return "/supplier";
    return redirectTo || "/account";
  }

  // Look in both tables at once. `.limit(1)` rather than `.maybeSingle()` — a
  // company with two records would otherwise throw and block the login.
  async function lookupRoles(addr) {
    const clean = addr.trim();
    const [sup, cust] = await Promise.all([
      supabase.from("suppliers").select("id").ilike("email", clean).limit(1),
      supabase.from("customers").select("id").ilike("email", clean).limit(1),
    ]);
    return {
      hasSupplierRecord: !!(sup.data && sup.data.length),
      hasBuyerRecord:    !!(cust.data && cust.data.length),
    };
  }

  async function verifyOtp(){
    if(!otp.trim()){setError("Enter the code");return;}
    setLoading(true);setError("");
    try{
      const { data, error }=await supabase.auth.verifyOtp({email,token:otp,type:"email"});
      if(error)throw error;

      const savedRole = data?.user?.user_metadata?.role;

      let hasSupplierRecord=false, hasBuyerRecord=false;
      try {
        const r = await lookupRoles(email);
        hasSupplierRecord = r.hasSupplierRecord;
        hasBuyerRecord    = r.hasBuyerRecord;
      } catch(e){ console.error("Role lookup failed:", e); }

      const isSupplier = hasSupplierRecord || savedRole==="supplier" || savedRole==="both";
      const isBuyer    = hasBuyerRecord    || savedRole==="buyer"    || savedRole==="both";

      if (isSupplier || isBuyer) { finish(destinationFor({ isSupplier, isBuyer })); return; }

      // Nothing on file and no role chosen yet — ask.
      setStep("choose"); setLoading(false);
    }catch(e){ setError(e.message); setLoading(false); }
  }

  async function chooseRole(role){
    setLoading(true);
    try{ await supabase.auth.updateUser({ data:{ role } }); }catch(e){ console.error("Could not save role:", e); }
    finish(destinationFor({
      isSupplier: role==="supplier" || role==="both",
      isBuyer:    role==="buyer"    || role==="both",
    }));
  }

  return(
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",zIndex:500,display:"flex",alignItems:"center",justifyContent:"center",padding:16}}>
      <div style={{background:"white",borderRadius:16,padding:32,width:"100%",maxWidth:400,position:"relative"}}>
        <button onClick={onClose} style={{position:"absolute",top:16,right:16,background:"none",border:"none",fontSize:20,color:"#94a3b8",cursor:"pointer"}}>×</button>
        <div style={{textAlign:"center",marginBottom:20}}>
          <img src="/logo.png" alt="Ingredientz" style={{height:32,objectFit:"contain"}}/>
        </div>
        {step==="choose"?(
          <div>
            <div style={{fontFamily:"'DM Serif Display',serif",fontSize:22,color:"#0D1F3C",marginBottom:6,textAlign:"center"}}>How will you use Ingredientz?</div>
            <div style={{fontSize:13,color:"#64748b",marginBottom:18,textAlign:"center"}}>Pick one to get started — you can switch anytime.</div>
            {[
              ["buyer","🛒","I'm a buyer","Source ingredients, request quotes, place orders"],
              ["supplier","🏭","I'm a supplier","List your products and manage documents"],
              ["both","🔁","Both","We buy and we supply"]
            ].map(([role,icon,title,desc])=>(
              <button key={role} onClick={()=>chooseRole(role)} disabled={loading}
                style={{width:"100%",textAlign:"left",display:"flex",gap:12,alignItems:"center",background:"white",border:"1px solid #e2e8f0",borderRadius:10,padding:"12px 14px",marginBottom:10,cursor:loading?"not-allowed":"pointer"}}
                onMouseEnter={e=>e.currentTarget.style.borderColor="#0D1F3C"}
                onMouseLeave={e=>e.currentTarget.style.borderColor="#e2e8f0"}>
                <span style={{fontSize:22}}>{icon}</span>
                <span><span style={{display:"block",fontWeight:600,fontSize:14,color:"#0D1F3C"}}>{title}</span><span style={{fontSize:12,color:"#64748b"}}>{desc}</span></span>
              </button>
            ))}
            <div style={{fontSize:11,color:"#94a3b8",textAlign:"center",marginTop:4,lineHeight:1.6}}>
              Buying and supplying both work from one account — you can move between them whenever you like.
            </div>
          </div>
        ):step==="done"?(
          <div style={{textAlign:"center",padding:"16px 0"}}>
            <div style={{fontSize:40,marginBottom:12}}>✓</div>
            <div style={{fontSize:16,fontWeight:600,color:"#0D1F3C"}}>Logged in</div>
            <div style={{fontSize:13,color:"#64748b",marginTop:6}}>Taking you through…</div>
          </div>
        ):(
          <>
            <div style={{fontFamily:"'DM Serif Display',serif",fontSize:22,color:"#0D1F3C",marginBottom:6}}>{step==="email"?"Login to your account":"Enter your code"}</div>
            <div style={{fontSize:13,color:"#64748b",marginBottom:24}}>{step==="email"?"Enter your business email. We'll email you a 6-digit code.":`We sent a 6-digit code to ${email}`}</div>
            {step==="email"
              ?<input value={email} onChange={e=>setEmail(e.target.value)} onKeyDown={e=>e.key==="Enter"&&sendOtp()} type="email" placeholder="you@company.com" style={{width:"100%",border:"1px solid #e2e8f0",borderRadius:8,padding:"10px 14px",fontSize:14,outline:"none",marginBottom:12}}/>
              :<div>
                <input value={otp} onChange={e=>setOtp(e.target.value)} onKeyDown={e=>e.key==="Enter"&&verifyOtp()} type="text" inputMode="numeric" autoComplete="one-time-code" placeholder="123456" maxLength={8} style={{width:"100%",border:"1px solid #e2e8f0",borderRadius:8,padding:"10px 14px",fontSize:24,letterSpacing:8,outline:"none",marginBottom:12,textAlign:"center"}}/>
              </div>
            }
            {error&&<div style={{fontSize:12,color:"#ef4444",marginBottom:10}}>{error}</div>}
            <button onClick={step==="email"?sendOtp:verifyOtp} disabled={loading} style={{width:"100%",background:"#0D1F3C",color:"white",border:"none",borderRadius:8,padding:11,fontSize:13,fontWeight:500,cursor:"pointer",opacity:loading?0.7:1}}>
              {loading?"One moment…":step==="email"?"Email me a code →":"Verify code →"}
            </button>
            {step==="otp"&&<button onClick={()=>{setStep("email");setOtp("");}} style={{width:"100%",background:"none",border:"none",color:"#64748b",fontSize:12,marginTop:10,cursor:"pointer"}}>← Use a different email</button>}
            {step==="email"&&(
              <div style={{marginTop:16,paddingTop:16,borderTop:"1px solid #f1f5f9",textAlign:"center"}}>
                <Link to="/supplier" onClick={onClose} style={{color:"#0EA5A0",fontSize:12,fontWeight:600,textDecoration:"none"}}>Supplier? Enter the supplier portal →</Link>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
