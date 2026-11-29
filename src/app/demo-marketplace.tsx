"use client";

import { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Transaction } from "@solana/web3.js";
import { ArrowUpRight, BadgeCheck, CircleDollarSign, Ticket, X } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  authenticateDemoWallet,
  buyDemoPass,
  createDemoPass,
  demoListings,
  readDemoListings,
  type DemoListing,
  type DemoPass,
} from "@/lib/demo-marketplace";
import "./marketplace.css";

const money = (minor: number) => `$${(minor / 100).toFixed(2)}`;

type ResaleListing = {
  id: string;
  assetAddress: string;
  sellerWallet: string;
  priceMinor: number;
  createdAt: string;
  event: {
    title: string;
    category: string;
    city: string;
    country: string;
    venue: string | null;
    startsAt: string;
    dateLabel: string | null;
    imageUrl: string;
  };
};

export function DemoMarketplace() {
  const router = useRouter();
  const { publicKey, signMessage, signTransaction } = useWallet();
  const { connection } = useConnection();
  const [selected, setSelected] = useState<DemoListing | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [listings, setListings] = useState<ResaleListing[]>([]);
  const [onchainResaleConfigured, setOnchainResaleConfigured] = useState(false);
  const [browserDemoListings, setBrowserDemoListings] = useState<DemoPass[]>([]);
  const [listingsLoading, setListingsLoading] = useState(true);
  const [buyingListing, setBuyingListing] = useState<string | null>(null);
  const [marketplaceError, setMarketplaceError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadListings() {
      try {
        const response = await fetch("/api/resale-listings");
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load active fan listings.");
        if (active) {
          setListings(data.listings ?? []);
          setOnchainResaleConfigured(data.configured === true);
        }
      } catch (cause) {
        if (active) setMarketplaceError(cause instanceof Error ? cause.message : "Could not load active fan listings.");
      } finally {
        if (active) setListingsLoading(false);
      }
    }
    void loadListings();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    function refreshDemoListings() {
      try {
        setBrowserDemoListings(readDemoListings());
      } catch (cause) {
        setMarketplaceError(cause instanceof Error ? cause.message : "Could not load browser demo listings.");
      }
    }
    refreshDemoListings();
    window.addEventListener("storage", refreshDemoListings);
    return () => window.removeEventListener("storage", refreshDemoListings);
  }, []);

  async function ensureWalletSession(wallet: string) {
    if (!signMessage) throw new Error("This wallet cannot sign messages for private account access.");
    const sessionResponse = await fetch("/api/auth/session");
    const session = await sessionResponse.json();
    if (session.authenticated && session.wallet === wallet) return;

    const challengeResponse = await fetch("/api/auth/challenge", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ wallet }),
    });
    const challenge = await challengeResponse.json();
    if (!challengeResponse.ok) throw new Error(challenge.error || "Could not start wallet sign-in.");
    const signatureBytes = await signMessage(new TextEncoder().encode(challenge.message));
    const signature = btoa(String.fromCharCode(...signatureBytes));
    const verifyResponse = await fetch("/api/auth/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ challengeId: challenge.challengeId, wallet, signature }),
    });
    const verified = await verifyResponse.json();
    if (!verifyResponse.ok) throw new Error(verified.error || "Wallet sign-in failed.");
  }

  async function buyRealListing(listing: ResaleListing) {
    if (!publicKey || !signTransaction) {
      setMarketplaceError("Connect a Solana wallet before buying a Devnet resale listing.");
      return;
    }
    setBuyingListing(listing.id);
    setMarketplaceError("");
    try {
      await ensureWalletSession(publicKey.toBase58());
      const prepareResponse = await fetch(`/api/resale-listings/${listing.id}/purchase`, { method: "POST" });
      const prepared = await prepareResponse.json();
      if (!prepareResponse.ok) throw new Error(prepared.error || "Could not prepare this resale purchase.");
      const transaction = Transaction.from(Uint8Array.from(atob(prepared.transaction), char => char.charCodeAt(0)));
      const signed = await signTransaction(transaction);
      const signature = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: false, preflightCommitment: "confirmed" });
      const confirmation = await connection.confirmTransaction({
        signature,
        blockhash: signed.recentBlockhash!,
        lastValidBlockHeight: prepared.lastValidBlockHeight,
      }, "finalized");
      if (confirmation.value.err) throw new Error("Solana rejected this resale purchase.");
      const confirmResponse = await fetch(`/api/resale-listings/${listing.id}/purchase`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ signature }),
      });
      const confirmed = await confirmResponse.json();
      if (!confirmResponse.ok) throw new Error(confirmed.error || "Could not confirm your new pass.");
      router.push("/my-passes?resalePurchase=1");
    } catch (cause) {
      setMarketplaceError(cause instanceof Error ? cause.message : "Could not complete the resale purchase.");
    } finally {
      setBuyingListing(null);
    }
  }

  async function completeDemoPurchase() {
    if (!selected) return;
    if (!publicKey || !signMessage) {
      setError("Connect a wallet that supports message signing to authenticate this demo purchase.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const wallet = publicKey.toBase58();
      await authenticateDemoWallet(wallet, signMessage);
      let passId: string;
      if (selected.demoPassId) {
        buyDemoPass(selected.demoPassId, wallet);
        passId = selected.demoPassId;
      } else {
        passId = createDemoPass(selected, wallet).passId;
      }
      router.push(`/my-passes?demoPurchase=${encodeURIComponent(passId)}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this demo pass.");
      setBusy(false);
    }
  }

  const renderedDemoListings: DemoListing[] = [
    ...demoListings,
    ...browserDemoListings.map(pass => ({
      ...pass,
      demoPassId: pass.passId,
      seller: `Demo wallet ${pass.ownerWallet.slice(0, 5)}…${pass.ownerWallet.slice(-4)}`,
      priceMinor: pass.resalePriceMinor ?? pass.priceMinor,
    })),
  ];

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
      <div className="real-marketplace">
        <div className="real-marketplace-heading">
          <div><span className="real-listing-live" /> ON-CHAIN DEVNET RESALE</div>
          <small>USDC · fixed price</small>
        </div>
        {marketplaceError && <p className="notice" role="alert">{marketplaceError}</p>}
        {listingsLoading ? (
          <div className="real-marketplace-empty">Loading verified resale listings…</div>
        ) : listings.length ? (
          <div className="marketplace-grid">
            {listings.map(listing => (
              <article className="marketplace-card real-listing-card" key={listing.id}>
                <div className="marketplace-cover">
                  <img src={listing.event.imageUrl} alt="" />
                  <span className="marketplace-category">{listing.event.category}</span>
                  <span className="marketplace-chain-tag">ON-CHAIN LISTING</span>
                </div>
                <div className="marketplace-card-content">
                  <small>{listing.event.dateLabel ?? new Date(listing.event.startsAt).toLocaleDateString("en-US", { dateStyle: "medium" })}</small>
                  <h3>{listing.event.title}</h3>
                  <p>{listing.event.city}, {listing.event.country} <span>·</span> {listing.event.venue || "Venue details on event page"}</p>
                  <div className="marketplace-seller">
                    <span className="seller-avatar">{listing.sellerWallet.slice(0, 1)}</span>
                    <span>{listing.sellerWallet.slice(0, 5)}…{listing.sellerWallet.slice(-4)}<small>Verified wallet seller · Solana Devnet</small></span>
                    <BadgeCheck size={15} />
                  </div>
                  <div className="marketplace-card-footer">
                    <b>{money(listing.priceMinor)} USDC</b>
                    <button disabled={buyingListing === listing.id} onClick={() => buyRealListing(listing)}>
                      {buyingListing === listing.id ? "Confirming…" : "Buy with USDC"} <ArrowUpRight size={14} />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : !onchainResaleConfigured ? (
          <div className="real-marketplace-empty">
            <Ticket size={21} />
            <b>On-chain resale is not configured.</b>
            <span>Use the clearly labeled browser demo below to try listing and buying without a database, program deployment, or funds.</span>
          </div>
        ) : (
          <div className="real-marketplace-empty">
            <Ticket size={21} />
            <b>No active fan listings yet.</b>
            <span>List an eligible PASS ticket from My Passes; it appears here after Devnet confirmation.</span>
          </div>
        )}
      </div>
      <div className="demo-resale-disclosure">
        <b>BROWSER-ONLY RESALE SIMULATION</b>
        <span>List a demo pass from My Passes, then connect a different wallet in this browser to simulate a third-party purchase. Listings are not shared across browsers and no funds or on-chain assets move.</span>
      </div>
      <div className="marketplace-grid">
        {renderedDemoListings.map(listing => {
          const ownListing = browserDemoListings.some(pass =>
            pass.passId === listing.demoPassId && pass.ownerWallet === publicKey?.toBase58()
          );
          return (
          <article className="marketplace-card" key={listing.id}>
            <div className="marketplace-cover">
              <img src={listing.imageUrl} alt="" />
              <span className="marketplace-category">{listing.category}</span>
              <span className="marketplace-demo-tag">{listing.demoPassId ? "BROWSER DEMO RESALE" : "DEMO LISTING"}</span>
            </div>
            <div className="marketplace-card-content">
              <small>{listing.dateLabel}</small>
              <h3>{listing.title}</h3>
              <p>{listing.location} <span>·</span> {listing.section}</p>
              <div className="marketplace-seller"><span className="seller-avatar">{listing.seller[0]}</span><span>{listing.seller}<small>Sample listing · not a real seller</small></span><BadgeCheck size={15} /></div>
              <div className="marketplace-card-footer">
                <b>{money(listing.priceMinor)}</b>
                <button disabled={ownListing} onClick={() => { setSelected(listing); setError(""); }}>
                  {ownListing ? "Your listing" : listing.demoPassId ? "View demo resale" : "View listing"} <ArrowUpRight size={14} />
                </button>
              </div>
            </div>
          </article>
          );
        })}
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
                This is not a real purchase. Sign a wallet message to verify the demo owner locally; no server session, payment API, funds, or on-chain asset is used. The pass is stored in this browser only and cannot be used for entry.
              </div>
              <button className="button-primary checkout-button" disabled={busy} onClick={() => void completeDemoPurchase()}>
                {busy ? "Simulating purchase…" : "Simulate demo purchase"} <ArrowUpRight size={16} />
              </button>
              {error && <p className="notice" role="alert">{error}</p>}
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
