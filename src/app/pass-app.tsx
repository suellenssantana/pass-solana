"use client";
import { useEffect, useMemo, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { Transaction } from "@solana/web3.js";
import { ArrowUpRight, CalendarDays, Compass, Globe2, Heart, Search, ShieldCheck, Ticket, Wallet, X, Zap } from "lucide-react";
type EventItem = { id: string; slug: string; title: string; category: string; city: string; country: string; startsAt: string; priceMinor: number; imageUrl: string; description: string; capacity: number; sold: number };
const categories = ["All events", "Music", "Web3", "Conference", "Art", "Community"];
const money = (minor: number) => minor === 0 ? "Free" : "$" + (minor / 100).toFixed(2);
export function PassApp() {
  const [events, setEvents] = useState<EventItem[]>([]), [category, setCategory] = useState("All events"), [query, setQuery] = useState("");
  const [selected, setSelected] = useState<EventItem | null>(null), [quantity, setQuantity] = useState(1), [rail, setRail] = useState<"SOLANA_USDC"|"STRIPE">("SOLANA_USDC"), [email, setEmail] = useState(""), [emailCode, setEmailCode] = useState(""), [emailSent, setEmailSent] = useState(false), [emailVerified, setEmailVerified] = useState(false);
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
  const { publicKey, connected, signTransaction, signMessage } = useWallet(); const { connection } = useConnection();
  useEffect(() => { fetch("/api/events").then(r => r.json()).then(d => setEvents(d.events || [])).catch(() => setNotice("Could not load events. Check the database connection.")); }, []);
  const filtered = useMemo(() => events.filter(e => (category === "All events" || e.category === category) && [e.title,e.city,e.country,e.category].join(" ").toLowerCase().includes(query.toLowerCase())), [events,category,query]);
  async function sendEmailCode() { try { const r = await fetch("/api/auth/email/challenge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) }); const d = await r.json(); if (!r.ok) throw new Error(d.error); setEmailSent(true); setNotice("A sign-in code was sent to your email."); } catch(e) { setNotice(e instanceof Error ? e.message : "Could not send email code"); } }
  async function verifyEmailCode() { try { const r = await fetch("/api/auth/email/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, code: emailCode }) }); const d = await r.json(); if (!r.ok) throw new Error(d.error); setEmailVerified(true); setNotice("Email verified. You can continue to checkout."); } catch(e) { setNotice(e instanceof Error ? e.message : "Email verification failed"); } }
  async function checkout() {
    if (!selected) return;
    if (selected.priceMinor === 0) {
      if (rail === "SOLANA_USDC" && (!connected || !publicKey || !signMessage)) { setNotice("Connect a wallet that supports message signing to claim this free Pass."); return; }
      if (rail === "STRIPE" && !emailVerified) { setNotice("Verify your email before claiming this free Pass."); return; }
      setBusy(true); setNotice("");
      try {
        if (rail === "SOLANA_USDC" && publicKey && signMessage) {
          const current = await (await fetch("/api/auth/session")).json();
          if (!current.authenticated) {
            const cResponse = await fetch("/api/auth/challenge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: publicKey.toBase58() }) });
            const c = await cResponse.json(); if (!cResponse.ok) throw new Error(c.error);
            const signed = await signMessage(new TextEncoder().encode(c.message));
            const signature = btoa(Array.from(signed).map(byte => String.fromCharCode(byte)).join(""));
            const v = await fetch("/api/auth/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ challengeId: c.challengeId, wallet: publicKey.toBase58(), signature }) });
            const verified = await v.json(); if (!v.ok) throw new Error(verified.error);
          }
        }
        const r = await fetch(`/api/events/${selected.id}/rsvp`, { method: "POST" }); const d = await r.json(); if (!r.ok) throw new Error(d.error);
        window.location.assign("/my-passes");
      } catch (e) { setNotice(e instanceof Error ? e.message : "Could not claim free Pass"); }
      finally { setBusy(false); }
      return;
    }
    if (rail === "SOLANA_USDC" && !connected) { setNotice("Connect a Solana wallet before paying with USDC."); return; }
    if (rail === "STRIPE" && !emailVerified) { setNotice("Verify your email before continuing to card checkout."); return; }
    setBusy(true); setNotice("");
    try {
      if (rail === "SOLANA_USDC") {
        if (!publicKey || !signMessage) throw new Error("Your wallet does not support message signing");
        const sessionResponse = await fetch("/api/auth/session");
        const session = await sessionResponse.json();
        if (!session.authenticated || session.wallet !== publicKey.toBase58()) {
          const challengeResponse = await fetch("/api/auth/challenge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: publicKey.toBase58() }) });
          const challenge = await challengeResponse.json(); if (!challengeResponse.ok) throw new Error(challenge.error || "Could not start wallet sign-in");
          const signedMessage = await signMessage(new TextEncoder().encode(challenge.message));
          const signature = btoa(Array.from(signedMessage).map(byte => String.fromCharCode(byte)).join(""));
          const verified = await fetch("/api/auth/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ challengeId: challenge.challengeId, wallet: publicKey.toBase58(), signature }) });
          const verifiedData = await verified.json(); if (!verified.ok) throw new Error(verifiedData.error || "Wallet sign-in failed");
        }
      }
      const create = await fetch("/api/orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ eventId: selected.id, quantity, paymentRail: rail, buyerEmail: email || undefined }) });
      const created = await create.json(); if (!create.ok) throw new Error(created.error || "Could not create order");
      if (rail === "STRIPE") {
        const response = await fetch(`/api/orders/${created.order.id}/stripe`, { method: "POST" }); const data = await response.json(); if (!response.ok) throw new Error(data.error || "Card checkout unavailable");
        window.location.assign(data.url); return;
      }
      if (!publicKey || !signTransaction) throw new Error("Wallet does not support transaction signing");
      const prepared = await fetch(`/api/orders/${created.order.id}/solana`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: publicKey.toBase58() }) });
      const txData = await prepared.json(); if (!prepared.ok) throw new Error(txData.error || "Could not prepare payment");
      const bytes = Uint8Array.from(atob(txData.transaction), c => c.charCodeAt(0));
      const transaction = Transaction.from(bytes); const signed = await signTransaction(transaction);
      const signature = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: false, preflightCommitment: "confirmed" });
      await connection.confirmTransaction({ signature, blockhash: transaction.recentBlockhash!, lastValidBlockHeight: txData.lastValidBlockHeight }, "finalized");
      const confirmation = await fetch(`/api/orders/${created.order.id}/confirm`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ signature, wallet: publicKey.toBase58() }) });
      const confirmed = await confirmation.json(); if (!confirmation.ok) throw new Error(confirmed.error || "Payment confirmation failed");
      window.location.assign("/my-passes?paid=1");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Checkout failed"); }
    finally { setBusy(false); }
  }
  return <div className="pass-shell">
    <header className="topbar"><a className="wordmark" href="#"><span className="brand-mark"><Ticket size={18}/></span>pass<span className="lime">.</span></a><nav><a href="#explore">Explore</a><a href="#how">How it works</a><a href="#organizers">For organizers</a></nav><div className="top-actions"><span className="network-pill">● SOLANA DEVNET</span><WalletMultiButton className="wallet-connect"/></div></header>
    <main><section className="hero"><div className="hero-copy"><div className="eyebrow"><i/> THE NEXT GENERATION OF TICKETING</div><h1>Your world.<br/><em>One Pass away.</em></h1><p>Discover experiences worth remembering. Own your ticket, not just a screenshot. Powered by Solana.</p><div className="hero-ctas"><a className="button-primary" href="#explore">Explore events <ArrowUpRight size={16}/></a><a className="text-link" href="#how">How Pass works ↗</a></div><div className="hero-proof"><span>✦ ◎ ◈</span> Built for a world without borders · <Globe2 size={13}/> Global by design</div></div><div className="hero-visual"><div className="hero-image"><img src="https://images.unsplash.com/photo-1506157786151-b8491531f063?auto=format&fit=crop&w=1200&q=85" alt="Concert crowd"/><div className="image-caption"><small>FEATURED EXPERIENCE</small><b>Live the moment. Keep the Pass.</b><span>Verified access · Digital ownership</span></div></div><div className="floating-tag"><ShieldCheck size={16}/> VERIFIED ON SOLANA</div></div></section>
    <div className="ticker">OWN YOUR MOMENT　✳　NOT JUST A QR CODE　✳　BUILT ON SOLANA　✳　NO BORDERS. NO FRICTION.</div>
    <section className="section" id="explore"><div className="eyebrow">FIND YOUR NEXT MOMENT</div><div className="section-heading"><div><h2>Experiences, <em>unlocked.</em></h2><p>From local underground scenes to global gatherings.</p></div><a className="subtle-link" href="/my-passes">My Passes <ArrowUpRight size={15}/></a></div><div className="filter-row"><div className="category-tabs">{categories.map(c=><button key={c} className={category===c?"selected":""} onClick={()=>setCategory(c)}>{c}</button>)}</div><label className="search-box"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search events or cities..."/></label></div><div className="event-grid">{filtered.map(event=><article className="event-card" key={event.id} onClick={()=>{setSelected(event);setQuantity(1);setNotice("");}}><div className="event-cover"><img src={event.imageUrl} alt={event.title}/><span className="event-category">{event.category}</span><button className="favorite" aria-label="Save event" onClick={e=>{e.stopPropagation();e.currentTarget.classList.toggle("is-favorite");}}><Heart size={17}/></button></div><div className="event-content"><small>{new Date(event.startsAt).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"})}</small><h3>{event.title}</h3><p><Compass size={14}/> {event.city}, {event.country}</p><div className="event-bottom"><b>{money(event.priceMinor)}</b><button onClick={e=>{e.stopPropagation();setSelected(event);setQuantity(1);setNotice("");}}>Get Pass <ArrowUpRight size={15}/></button></div></div></article>)}</div>{filtered.length===0&&<p className="empty-state">No events found. Try another search.</p>}</section>
    <section className="section split-section" id="how"><div className="ticket-orb"><Ticket size={70}/><b>YOUR PASS<br/>YOUR MOMENT</b></div><div><div className="eyebrow">A BETTER WAY IN</div><h2>A ticket should be <em>more</em> than a ticket.</h2><p>Pass brings event discovery, ticket ownership and entry verification into one experience. Your ticket is verifiable, portable and secured with Solana — while access control stays fast and reliable.</p><div className="benefit"><ShieldCheck/><span><b>Proof of ownership</b><small>Verifiable passes. No fake screenshots.</small></span></div><div className="benefit"><Zap/><span><b>Borderless payments</b><small>Pay with USDC or familiar card checkout.</small></span></div><div className="benefit"><Globe2/><span><b>Yours to carry</b><small>Your passes stay in one place.</small></span></div></div></section>
    <section className="section organizer-section" id="organizers"><div className="organizer-panel"><div className="eyebrow">FOR THE PEOPLE WHO MAKE IT HAPPEN</div><h2>Your event.<br/><em>Your rules.</em></h2><p>Launch events, manage inventory and validate entry with a reliable check-in flow.</p><a className="button-primary" href="/organizer">Open organizer workspace <ArrowUpRight size={16}/></a><div className="organizer-steps"><span>01　Create your event</span><span>02　Set your ticket rules</span><span>03　Welcome your people</span></div></div></section></main>
    <footer><a className="wordmark" href="#"><span className="brand-mark"><Ticket size={18}/></span>pass<span className="lime">.</span></a><span>Experiences are better when they're yours.</span><div><a href="#explore">Explore</a><a href="/my-passes">My Passes</a><a href="/check-in">Check-in</a><span>© 2026 Pass</span></div></footer>
    {selected&&<div className="overlay" onClick={()=>setSelected(null)}><div className="checkout-modal" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setSelected(null)}><X/></button><img className="modal-cover" src={selected.imageUrl} alt={selected.title}/><div className="modal-content"><small>{selected.category} · {new Date(selected.startsAt).toLocaleString("en-US",{dateStyle:"medium",timeStyle:"short"})}</small><h2>{selected.title}</h2><p>{selected.description}</p><div className="modal-location">{selected.city}, {selected.country}<b>{money(selected.priceMinor)}</b></div><label className="field-label">Quantity <select value={quantity} onChange={e=>setQuantity(Number(e.target.value))}>{[1,2,3,4].map(n=><option key={n} value={n}>{n}</option>)}</select></label><div className="payment-choice"><button className={rail==="SOLANA_USDC"?"chosen":""} onClick={()=>setRail("SOLANA_USDC")}>◎ Pay with USDC</button><button className={rail==="STRIPE"?"chosen":""} onClick={()=>setRail("STRIPE")}>Card payment</button></div>{rail==="STRIPE"&&<div className="email-auth"><input className="email-input" type="email" value={email} onChange={e=>{setEmail(e.target.value);setEmailVerified(false);setEmailSent(false);}} placeholder="Your email address"/><button className="auth-action" onClick={sendEmailCode} disabled={!email.includes("@")}>Send code</button>{emailSent&&!emailVerified&&<><input className="email-input" inputMode="numeric" maxLength={6} value={emailCode} onChange={e=>setEmailCode(e.target.value)} placeholder="6-digit email code"/><button className="auth-action" onClick={verifyEmailCode} disabled={emailCode.length!==6}>Verify email</button></>}{emailVerified&&<small className="verified-note">✓ Email verified</small>}</div>}<button className="button-primary checkout-button" disabled={busy} onClick={checkout}>{busy?"Processing…":rail==="SOLANA_USDC"?"Pay with Solana Devnet":"Continue to secure checkout"} <ArrowUpRight size={16}/></button>{notice&&<p className="notice">{notice}</p>}<small className="fine-print">Demo events. Solana and Stripe checkout require deployment configuration. Never share your recovery phrase.</small></div></div></div>}
  </div>;
}
