"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { ArrowLeft, Ticket } from "lucide-react";
import { PublicKey, Transaction } from "@solana/web3.js";
import { createEventInstruction } from "@/lib/pass-program";
import "../workspace.css";

type ChainConfig = { configured: boolean; programId?: string; treasury?: string; usdcMint?: string; metadataBaseUrl?: string; error?: string };

function randomEventId() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

function slugify(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function encodeSignature(signature: Uint8Array) {
  let binary = "";
  for (const byte of signature) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export default function OrganizerPage() {
  const { connection } = useConnection();
  const { publicKey, connected, signMessage, sendTransaction } = useWallet();
  const [config, setConfig] = useState<ChainConfig | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Music");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const [venue, setVenue] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [imageUrl, setImageUrl] = useState("https://images.unsplash.com/photo-1506157786151-b8491531f063?auto=format&fit=crop&w=1200&q=85");
  const [price, setPrice] = useState("24");
  const [capacity, setCapacity] = useState("100");

  useEffect(() => {
    fetch("/api/chain/config")
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "On-chain publishing is not configured.");
        setConfig(data);
      })
      .catch(error => setNotice(error instanceof Error ? error.message : "Could not load Devnet configuration."));
  }, []);

  async function ensureWalletSession(wallet: string) {
    const currentResponse = await fetch("/api/auth/session");
    const current = await currentResponse.json();
    if (current.authenticated && current.wallet === wallet) return;
    if (!signMessage || !publicKey) throw new Error("This wallet cannot sign a login message.");

    const challengeResponse = await fetch("/api/auth/challenge", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ wallet }),
    });
    const challenge = await challengeResponse.json();
    if (!challengeResponse.ok) throw new Error(challenge.error || "Could not start wallet sign-in.");
    const signature = await signMessage(new TextEncoder().encode(challenge.message));
    const verifyResponse = await fetch("/api/auth/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        challengeId: challenge.challengeId,
        wallet,
        signature: encodeSignature(signature),
      }),
    });
    const verified = await verifyResponse.json();
    if (!verifyResponse.ok) throw new Error(verified.error || "Wallet sign-in failed.");
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!publicKey || !connected || !sendTransaction) {
      setNotice("Connect a Solana wallet that can send Devnet transactions.");
      return;
    }
    if (!config?.configured || !config.treasury || !config.metadataBaseUrl) {
      setNotice("Configure the PASS program, Devnet treasury, and public app URL before publishing.");
      return;
    }
    const cleanTitle = title.trim();
    const startsAtDate = new Date(startsAt);
    const priceMinor = Math.round(Number(price) * 100);
    const capacityValue = Number(capacity);
    if (new TextEncoder().encode(cleanTitle).length > 96
      || !Number.isFinite(startsAtDate.getTime())
      || startsAtDate.getTime() <= Date.now()
      || !imageUrl.startsWith("https://")
      || !Number.isSafeInteger(priceMinor) || priceMinor < 1 || priceMinor > 100_000_000
      || !Number.isInteger(capacityValue) || capacityValue < 1 || capacityValue > 100_000) {
      setNotice("Check the event title, future date, HTTPS image, price, and ticket supply.");
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      const eventId = randomEventId();
      const slug = `${slugify(title).slice(0, 60)}-${eventId.slice(0, 8)}`;
      const metadataUri = `${config.metadataBaseUrl}/api/events/${slug}/metadata`;
      if (new TextEncoder().encode(metadataUri).length > 200) {
        throw new Error("The configured app URL is too long for on-chain metadata.");
      }
      const instruction = createEventInstruction({
        organizer: publicKey,
        eventId: Uint8Array.from(eventId.match(/.{2}/g)!, byte => Number.parseInt(byte, 16)),
        title: cleanTitle,
        metadataUri,
        capacity: capacityValue,
        priceUsdc: BigInt(priceMinor) * 10_000n,
        treasury: new PublicKey(config.treasury),
      });
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      const transaction = new Transaction({
        feePayer: publicKey,
        recentBlockhash: blockhash,
      }).add(instruction);
      const signature = await sendTransaction(transaction, connection);
      const confirmation = await connection.confirmTransaction({
        signature,
        blockhash,
        lastValidBlockHeight,
      }, "finalized");
      if (confirmation.value.err) throw new Error("The on-chain event transaction failed.");

      await ensureWalletSession(publicKey.toBase58());
      const response = await fetch("/api/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          slug,
          chainEventId: eventId,
          title: cleanTitle,
          description: description.trim(),
          category,
          city: city.trim(),
          country: country.trim(),
          venue: venue.trim() || undefined,
          startsAt: startsAtDate.toISOString(),
          imageUrl,
          capacity: capacityValue,
          priceMinor,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not publish the event in PASS.");
      setNotice(`Event is live on Solana Devnet. Transaction: ${signature}`);
      setTitle("");
      setDescription("");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Event publishing failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="workspace">
      <header>
        <Link href="/" className="wordmark"><span className="brand-mark"><Ticket size={18} /></span>pass<span className="lime">.</span></Link>
        <WalletMultiButton className="wallet-connect" />
      </header>
      <section className="workspace-content scanner">
        <Link href="/" className="back-link"><ArrowLeft size={14} /> Back to Pass</Link>
        <div className="eyebrow">ORGANIZER WORKSPACE · SOLANA DEVNET</div>
        <h1>Publish an <em>event.</em></h1>
        <p className="workspace-lead">Create the event authority on-chain first. Tickets will use its fixed price, supply, USDC treasury and metadata.</p>
        <div className="scanner-panel">
          {!config?.configured && <p className="notice">Devnet contract configuration is missing. Set PASS_PROGRAM_ID and SOLANA_TREASURY_ADDRESS.</p>}
          <form className="event-form" onSubmit={publish}>
            <label>Event name<input required minLength={3} maxLength={96} value={title} onChange={event => setTitle(event.target.value)} /></label>
            <label>Description<textarea required minLength={10} maxLength={2000} value={description} onChange={event => setDescription(event.target.value)} /></label>
            <label>Category<select value={category} onChange={event => setCategory(event.target.value)}>{["Music", "Web3", "Conference", "Art", "Community"].map(value => <option key={value}>{value}</option>)}</select></label>
            <div className="event-form-row">
              <label>City<input required minLength={2} maxLength={80} value={city} onChange={event => setCity(event.target.value)} /></label>
              <label>Country<input required minLength={2} maxLength={80} value={country} onChange={event => setCountry(event.target.value)} /></label>
            </div>
            <label>Venue<input maxLength={120} value={venue} onChange={event => setVenue(event.target.value)} /></label>
            <label>Start date and time<input required type="datetime-local" value={startsAt} onChange={event => setStartsAt(event.target.value)} /></label>
            <label>Event image URL<input required type="url" value={imageUrl} onChange={event => setImageUrl(event.target.value)} /></label>
            <div className="event-form-row">
              <label>Price (USDC)<input required type="number" min="0.01" max="1000000" step="0.01" value={price} onChange={event => setPrice(event.target.value)} /></label>
              <label>Supply<input required type="number" min="1" max="100000" step="1" value={capacity} onChange={event => setCapacity(event.target.value)} /></label>
            </div>
            <button className="button-primary" disabled={busy || !connected || !config?.configured}>
              {busy ? "Publishing on Solana…" : "Create event on-chain"}
            </button>
          </form>
          {notice && <p className="notice">{notice}</p>}
        </div>
        <small className="fine-print">Publishing needs Devnet SOL for rent and transaction fees. This prototype does not upload event images; use an HTTPS image URL.</small>
      </section>
    </main>
  );
}
