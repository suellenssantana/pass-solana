"use client";

import { useState } from "react";
import { ArrowUpRight, BadgeCheck, CircleDollarSign, Ticket, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { createDemoPass, demoListings, type DemoListing } from "@/lib/demo-marketplace";
import "./marketplace.css";

const money = (minor: number) => `$${(minor / 100).toFixed(2)}`;

export function DemoMarketplace() {
  const router = useRouter();
  const [selected, setSelected] = useState<DemoListing | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function completeDemoPurchase() {
    if (!selected) return;
    setBusy(true);
    setError("");
    try {
      const pass = createDemoPass(selected);
      router.push(`/my-passes?demoPurchase=${encodeURIComponent(pass.passId)}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this demo pass.");
      setBusy(false);
    }
  }

  return (
    <section className="marketplace-section" id="marketplace" aria-labelledby="marketplace-title">
      <div className="marketplace-heading">
        <div>
          <div className="eyebrow">FAN-TO-FAN RESALE · INTERACTIVE PREVIEW</div>
          <h2 id="marketplace-title">The next big <em>moment.</em></h2>
          <p>Explore a sample resale flow. These fictional listings and sellers are for product demonstration only.</p>
        </div>
        <a className="marketplace-wallet-link" href="/my-passes"><Ticket size={15} /> My Passes</a>
      </div>
      <div className="marketplace-grid">
        {demoListings.map(listing => (
          <article className="marketplace-card" key={listing.id}>
            <div className="marketplace-cover">
              <img src={listing.imageUrl} alt="" />
              <span className="marketplace-category">{listing.category}</span>
              <span className="marketplace-demo-tag">DEMO LISTING</span>
            </div>
            <div className="marketplace-card-content">
              <small>{listing.dateLabel}</small>
              <h3>{listing.title}</h3>
              <p>{listing.location} <span>·</span> {listing.section}</p>
              <div className="marketplace-seller"><span className="seller-avatar">{listing.seller[0]}</span><span>{listing.seller}<small>Sample listing · not a real seller</small></span><BadgeCheck size={15} /></div>
              <div className="marketplace-card-footer">
                <b>{money(listing.priceMinor)}</b>
                <button onClick={() => { setSelected(listing); setError(""); }}>
                  View listing <ArrowUpRight size={14} />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
      <p className="marketplace-disclosure"><CircleDollarSign size={15} /> Demo only: no money is collected, no real ticket is transferred, and these listings do not grant event admission.</p>

      {selected && (
        <div className="overlay" onClick={() => !busy && setSelected(null)}>
          <section className="checkout-modal marketplace-modal" role="dialog" aria-modal="true" aria-labelledby="demo-listing-title" onClick={event => event.stopPropagation()}>
            <button className="modal-close" aria-label="Close listing" disabled={busy} onClick={() => setSelected(null)}><X size={18} /></button>
            <img className="modal-cover" src={selected.imageUrl} alt="" />
            <div className="modal-content">
              <small>{selected.category} · SIMULATED RESALE</small>
              <h2 id="demo-listing-title">{selected.title}</h2>
              <p>{selected.dateLabel}. This preview demonstrates a fan resale journey without representing an announced event or a real ticket.</p>
              <div className="marketplace-detail">
                <span>Seller<strong>{selected.seller}</strong></span>
                <span>Ticket area<strong>{selected.section}</strong></span>
                <span>Location<strong>{selected.location}</strong></span>
                <span>Demo price<strong>{money(selected.priceMinor)}</strong></span>
              </div>
              <div className="marketplace-demo-warning">
                This is not a real purchase. The next screen creates a clearly marked demo pass in this browser only. It has no monetary value and cannot be used for entry.
              </div>
              <button className="button-primary checkout-button" disabled={busy} onClick={completeDemoPurchase}>
                {busy ? "Creating demo pass…" : "Complete demo purchase"} <ArrowUpRight size={16} />
              </button>
              {error && <p className="notice" role="alert">{error}</p>}
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
