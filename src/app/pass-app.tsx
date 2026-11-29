"use client";
import { useEffect, useMemo, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { Keypair, Transaction } from "@solana/web3.js";
import { ArrowUpRight, CalendarDays, Compass, Globe2, Heart, Search, ShieldCheck, Ticket, Wallet, X, Zap } from "lucide-react";
import Link from "next/link";
import { getCuratedEventListings } from "@/lib/curated-events";
import { DemoMarketplace } from "./demo-marketplace";
import { ProductShowcase } from "./product-showcase";
type EventItem = { id: string; slug: string; title: string; category: string; city: string; country: string; venue: string | null; startsAt: string; dateLabel: string | null; officialUrl: string | null; priceMinor: number; imageUrl: string; description: string; capacity: number; sold: number; chainEventId: string | null; organizer: { wallet: string | null } };
const categories = ["All events", "Music", "Web3", "Conference", "Art", "Community"];
const money = (minor: number) => minor === 0 ? "Free" : "$" + (minor / 100).toFixed(2);
export function PassApp() {
  const [events, setEvents] = useState<EventItem[]>([]), [category, setCategory] = useState("All events"), [query, setQuery] = useState("");
  const [selected, setSelected] = useState<EventItem | null>(null), [quantity, setQuantity] = useState(1), [rail, setRail] = useState<"SOLANA_USDC"|"STRIPE">("SOLANA_USDC"), [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState(""), [catalogNotice, setCatalogNotice] = useState("");
  const { publicKey, connected, signTransaction } = useWallet(); const { connection } = useConnection();
  useEffect(() => {
    let active = true;
    async function loadEvents() {
      try {
        const response = await fetch("/api/events");
        if (!response.ok) throw new Error("Could not load event listings");
        const data = await response.json();
        if (!active) return;
        setEvents(data.events || []);
        setCatalogNotice(data.catalogMode === "curated" ? "Curated event preview. PASS does not sell admission to these events; use each organizer's official site." : "");
      } catch {
        if (!active) return;
        setEvents(getCuratedEventListings());
        setCatalogNotice("Showing curated event information only. Ticket purchases require a PASS event published on Solana Devnet.");
      }
    }
    void loadEvents();
    return () => { active = false; };
  }, []);
  const filtered = useMemo(() => events.filter(e => (category === "All events" || e.category === category) && [e.title,e.city,e.country,e.category].join(" ").toLowerCase().includes(query.toLowerCase())), [events,category,query]);
  const featuredEvent = events[0];
  async function checkout() {
    if (!selected) return;
    if (selected.priceMinor === 0) { setNotice("Free RSVP is coming in the next release."); return; }
    if (rail === "SOLANA_USDC" && !connected) { setNotice("Connect a Solana wallet before paying with USDC."); return; }
    if (rail === "SOLANA_USDC" && (!selected.chainEventId || !selected.organizer.wallet)) { setNotice("This event is not published on-chain yet. Organizers can publish a Devnet event from the organizer workspace."); return; }
    if (rail === "STRIPE" && !email.includes("@")) { setNotice("Enter a valid email for card checkout."); return; }
    setBusy(true); setNotice("");
    try {
      const create = await fetch("/api/orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ eventId: selected.id, quantity, paymentRail: rail, buyerWallet: publicKey?.toBase58(), buyerEmail: email || undefined }) });
      const created = await create.json(); if (!create.ok) throw new Error(created.error || "Could not create order");
      if (rail === "STRIPE") {
        const response = await fetch(`/api/orders/${created.order.id}/stripe`, { method: "POST" }); const data = await response.json(); if (!response.ok) throw new Error(data.error || "Card checkout unavailable");
        window.location.assign(data.url); return;
      }
      if (!publicKey || !signTransaction) throw new Error("Wallet does not support transaction signing");
      const asset = Keypair.generate();
      const prepared = await fetch(`/api/orders/${created.order.id}/solana`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: publicKey.toBase58(), asset: asset.publicKey.toBase58() }) });
      const txData = await prepared.json(); if (!prepared.ok) throw new Error(txData.error || "Could not prepare payment");
      const bytes = Uint8Array.from(atob(txData.transaction), c => c.charCodeAt(0));
      const transaction = Transaction.from(bytes); transaction.partialSign(asset); const signed = await signTransaction(transaction);
      const signature = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: false, preflightCommitment: "confirmed" });
      const transactionConfirmation = await connection.confirmTransaction({ signature, blockhash: transaction.recentBlockhash!, lastValidBlockHeight: txData.lastValidBlockHeight }, "finalized");
      if (transactionConfirmation.value.err) throw new Error("Solana rejected the ticket purchase.");
      const confirmation = await fetch(`/api/orders/${created.order.id}/confirm`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ signature, wallet: publicKey.toBase58(), asset: asset.publicKey.toBase58() }) });
      const confirmed = await confirmation.json(); if (!confirmation.ok) throw new Error(confirmed.error || "Payment confirmation failed");
      window.location.assign("/my-passes?paid=1");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Checkout failed"); }
    finally { setBusy(false); }
  }
  return <div className="pass-shell">
    <header className="topbar"><a className="wordmark" href="#"><span className="brand-mark"><Ticket size={18}/></span>pass<span className="lime">.</span></a><nav><a href="#explore">Explore</a><a href="#how">How it works</a><a href="#organizers">For organizers</a></nav><div className="top-actions"><span className="network-pill">● SOLANA DEVNET</span><WalletMultiButton className="wallet-connect"/></div></header>
    <main><section className="hero"><div className="hero-copy"><div className="eyebrow"><i/> THE NEXT GENERATION OF TICKETING</div><h1>Your world.<br/><em>One Pass away.</em></h1><p>Discover real experiences through trusted event pages. PASS ticketing is a clearly labeled Solana Devnet demonstration, not a substitute for official admission.</p><div className="hero-ctas"><a className="button-primary" href="#explore">Explore events <ArrowUpRight size={16}/></a><a className="text-link" href="#how">How Pass works ↗</a></div><div className="hero-proof"><span>✦ ◎ ◈</span> Built for a world without borders · <Globe2 size={13}/> Global by design</div></div><div className="hero-visual"><div className="hero-image"><img src={featuredEvent?.imageUrl ?? "https://images.unsplash.com/photo-1506157786151-b8491531f063?auto=format&fit=crop&w=1200&q=85"} alt=""/><div className="image-caption"><small>CURATED FEATURE</small><b>{featuredEvent?.title ?? "Live the moment. Keep the Pass."}</b><span>{featuredEvent ? `${featuredEvent.dateLabel ?? new Date(featuredEvent.startsAt).toLocaleDateString("en-US")} · ${featuredEvent.city}` : "Real events, with official details"}</span></div></div><div className="floating-tag"><ShieldCheck size={16}/> SOLANA DEVNET · DEMO</div></div></section>
    <div className="ticker">OWN YOUR MOMENT　✳　NOT JUST A QR CODE　✳　BUILT ON SOLANA　✳　NO BORDERS. NO FRICTION.</div>
    <ProductShowcase />
    <DemoMarketplace />
    <section className="section" id="explore"><div className="eyebrow">FIND YOUR NEXT MOMENT</div><div className="section-heading"><div><h2>Experiences, <em>unlocked.</em></h2><p>Real events, with verified dates and official information.</p></div><a className="subtle-link" href="/my-passes">My Passes <ArrowUpRight size={15}/></a></div><div className="filter-row"><div className="category-tabs">{categories.map(c=><button key={c} className={category===c?"selected":""} onClick={()=>setCategory(c)}>{c}</button>)}</div><label className="search-box"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search events or cities..."/></label></div>{catalogNotice&&<p className="notice">{catalogNotice}</p>}<div className="event-grid">{filtered.map(event=><article className="event-card" key={event.id}><div className="event-cover"><Link href={`/events/${event.slug}`} aria-label={`View ${event.title}`}><img src={event.imageUrl} alt=""/></Link><span className="event-category">{event.category}</span><button className="favorite" aria-label="Save event" onClick={e=>e.currentTarget.classList.toggle("is-favorite")}><Heart size={17}/></button></div><div className="event-content"><small>{event.dateLabel ?? new Date(event.startsAt).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"})}</small><h3><Link href={`/events/${event.slug}`}>{event.title}</Link></h3><p><Compass size={14}/> {event.city}, {event.country}</p><div className="event-bottom"><b>{event.officialUrl ? "Official site" : money(event.priceMinor)}</b>{event.officialUrl ? <Link href={`/events/${event.slug}`}>View event <ArrowUpRight size={15}/></Link> : <button onClick={()=>{setSelected(event);setQuantity(1);setNotice("");}}>Get Pass <ArrowUpRight size={15}/></button>}</div></div></article>)}</div>{filtered.length===0&&<p className="empty-state">No events found. Try another search.</p>}</section>
    <section className="section split-section" id="how"><div className="ticket-orb"><Ticket size={70}/><b>YOUR PASS<br/>YOUR MOMENT</b></div><div><div className="eyebrow">A BETTER WAY IN</div><h2>A ticket should be <em>more</em> than a ticket.</h2><p>Pass brings event discovery, ticket ownership and entry verification into one experience. Your ticket is verifiable, portable and secured with Solana — while access control stays fast and reliable.</p><div className="benefit"><ShieldCheck/><span><b>Proof of ownership</b><small>Verifiable passes. No fake screenshots.</small></span></div><div className="benefit"><Zap/><span><b>Borderless payments</b><small>Pay with USDC or familiar card checkout.</small></span></div><div className="benefit"><Globe2/><span><b>Yours to carry</b><small>Your passes stay in one place.</small></span></div></div></section>
    <section className="section organizer-section" id="organizers"><div className="organizer-panel"><div className="eyebrow">FOR THE PEOPLE WHO MAKE IT HAPPEN</div><h2>Your event.<br/><em>Your rules.</em></h2><p>Launch events, manage inventory and validate entry with a reliable check-in flow.</p><a className="button-primary" href="/organizer">Open organizer workspace <ArrowUpRight size={16}/></a><div className="organizer-steps"><span>01　Create your event</span><span>02　Set your ticket rules</span><span>03　Welcome your people</span></div></div></section></main>
    <footer><a className="wordmark" href="#"><span className="brand-mark"><Ticket size={18}/></span>pass<span className="lime">.</span></a><span>Experiences are better when they're yours.</span><div><a href="#explore">Explore</a><a href="/my-passes">My Passes</a><a href="/check-in">Check-in</a><span>© 2026 Pass</span></div></footer>
    {selected&&<div className="overlay" onClick={()=>setSelected(null)}><div className="checkout-modal" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setSelected(null)}><X/></button><img className="modal-cover" src={selected.imageUrl} alt=""/><div className="modal-content"><small>{selected.category} · {selected.dateLabel ?? new Date(selected.startsAt).toLocaleString("en-US",{dateStyle:"medium",timeStyle:"short"})}</small><h2>{selected.title}</h2><p>{selected.description}</p><div className="modal-location">{[selected.venue,selected.city,selected.country].filter(Boolean).join(" · ")}<b>{selected.officialUrl ? "Official ticket site" : money(selected.priceMinor)}</b></div>{selected.officialUrl ? <><p className="notice">Discovery listing only: PASS is not selling admission to this event. The PASS Devnet checkout demo is not enabled for third-party events; no payment or valid event ticket is issued here.</p><a className="button-primary checkout-button" href={selected.officialUrl} target="_blank" rel="noopener noreferrer">Visit official event site <ArrowUpRight size={16}/></a></> : <><label className="field-label">Quantity <select value={quantity} onChange={e=>setQuantity(Number(e.target.value))}>{(rail==="SOLANA_USDC"?[1]:[1,2,3,4]).map(n=><option key={n} value={n}>{n}</option>)}</select></label><div className="payment-choice"><button className={rail==="SOLANA_USDC"?"chosen":""} onClick={()=>{setRail("SOLANA_USDC");setQuantity(1);}}>◎ Pay with USDC</button><button className={rail==="STRIPE"?"chosen":""} onClick={()=>setRail("STRIPE")}>Card payment</button></div>{rail==="STRIPE"&&<input className="email-input" type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="Email for your receipt"/>}{rail==="SOLANA_USDC"&&(!selected.chainEventId||!selected.organizer.wallet)&&<p className="notice">This event is not published on-chain yet. Organizers can publish a PASS event from the organizer workspace.</p>}<button className="button-primary checkout-button" disabled={busy} onClick={checkout}>{busy?"Processing…":rail==="SOLANA_USDC"?"Buy ticket & mint Core asset on Devnet":"Continue to secure checkout"} <ArrowUpRight size={16}/></button>{notice&&<p className="notice">{notice}</p>}<small className="fine-print">Devnet demonstration only. Never share your recovery phrase.</small></>}</div></div></div>}
  </div>;
}
