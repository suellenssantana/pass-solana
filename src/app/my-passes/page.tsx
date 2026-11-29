"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import QRCode from "qrcode";
import { ArrowLeft, Ticket } from "lucide-react";
import { createDemoQrPayload, readDemoPasses, type DemoPass } from "@/lib/demo-marketplace";
import "../demo-wallet.css";

type PassItem = {
  id: string;
  publicId: string;
  status: string;
  chainAsset: string | null;
  chainSignature: string | null;
  event: {
    title: string;
    city: string;
    country: string;
    startsAt: string;
    imageUrl: string;
    venue: string | null;
  };
};

export default function MyPassesPage() {
  const { publicKey, connected, signMessage } = useWallet();
  const [passes, setPasses] = useState<PassItem[]>([]);
  const [qr, setQr] = useState<Record<string, string>>({});
  const [authenticatedWallet, setAuthenticatedWallet] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [generatingQr, setGeneratingQr] = useState<string | null>(null);
  const [demoPasses, setDemoPasses] = useState<DemoPass[]>([]);
  const [demoQr, setDemoQr] = useState<Record<string, { image: string; expiresAt: number }>>({});
  const [demoWalletError, setDemoWalletError] = useState("");
  const [demoPurchaseMessage, setDemoPurchaseMessage] = useState("");
  const [clock, setClock] = useState(Date.now());

  useEffect(() => {
    try {
      const savedDemoPasses = readDemoPasses();
      setDemoPasses(savedDemoPasses);
      const purchaseId = new URLSearchParams(window.location.search).get("demoPurchase");
      if (purchaseId && savedDemoPasses.some(pass => pass.passId === purchaseId)) {
        setDemoPurchaseMessage("Demo purchase complete. Your simulated pass is now in this browser's demo wallet.");
      }
    } catch (cause) {
      setDemoWalletError(cause instanceof Error ? cause.message : "Could not load the demo wallet.");
    }
  }, []);

  useEffect(() => {
    if (demoPasses.length === 0) {
      setDemoQr({});
      return;
    }
    let cancelled = false;
    let generating = false;
    async function refreshDemoQrs() {
      if (generating) return;
      generating = true;
      try {
        const entries = await Promise.all(demoPasses.map(async pass => {
          const expiresAt = Date.now() + 45_000;
          const image = await QRCode.toDataURL(createDemoQrPayload(pass.passId, expiresAt), { width: 280, margin: 2 });
          return [pass.passId, { image, expiresAt }] as const;
        }));
        if (!cancelled) setDemoQr(Object.fromEntries(entries));
      } catch (cause) {
        if (!cancelled) setDemoWalletError(cause instanceof Error ? cause.message : "Could not generate the demo QR.");
      } finally {
        generating = false;
      }
    }
    void refreshDemoQrs();
    const refreshTimer = window.setInterval(() => void refreshDemoQrs(), 45_000);
    const clockTimer = window.setInterval(() => setClock(Date.now()), 1_000);
    return () => {
      cancelled = true;
      window.clearInterval(refreshTimer);
      window.clearInterval(clockTimer);
    };
  }, [demoPasses]);

  useEffect(() => {
    let cancelled = false;
    const wallet = publicKey?.toBase58();
    setPasses([]);
    setQr({});
    setAuthenticatedWallet(null);
    setError("");

    if (!wallet) return () => { cancelled = true; };
    const walletAddress = wallet;

    async function loadSessionPasses() {
      setLoading(true);
      try {
        const sessionResponse = await fetch("/api/auth/session");
        const session = await sessionResponse.json();
        if (!session.authenticated || session.wallet !== walletAddress) return;

        const response = await fetch("/api/passes");
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load your passes.");
        if (!cancelled) {
          setAuthenticatedWallet(walletAddress);
          setPasses(data.passes ?? []);
        }
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "Could not load your passes.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadSessionPasses();
    return () => { cancelled = true; };
  }, [publicKey]);

  async function signIn() {
    const walletKey = publicKey;
    if (!walletKey || !signMessage) {
      setError("This wallet does not support message signing.");
      return;
    }

    setSigningIn(true);
    setError("");
    try {
      const wallet = walletKey.toBase58();
      const challengeResponse = await fetch("/api/auth/challenge", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet }),
      });
      const challenge = await challengeResponse.json();
      if (!challengeResponse.ok) throw new Error(challenge.error || "Could not start wallet sign-in.");

      const signedMessage = await signMessage(new TextEncoder().encode(challenge.message));
      const signature = btoa(String.fromCharCode(...signedMessage));
      const verifyResponse = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ challengeId: challenge.challengeId, wallet, signature }),
      });
      const verified = await verifyResponse.json();
      if (!verifyResponse.ok) throw new Error(verified.error || "Wallet sign-in failed.");

      const passesResponse = await fetch("/api/passes");
      const data = await passesResponse.json();
      if (!passesResponse.ok) throw new Error(data.error || "Could not load your passes.");
      setAuthenticatedWallet(wallet);
      setPasses(data.passes ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Wallet sign-in failed.");
    } finally {
      setSigningIn(false);
    }
  }

  async function showQr(passId: string) {
    if (!authenticatedWallet) return;
    setGeneratingQr(passId);
    setError("");
    try {
      const response = await fetch(`/api/passes/${passId}/qr`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not generate QR code.");
      const image = await QRCode.toDataURL(data.token, { width: 280, margin: 2 });
      setQr(current => ({ ...current, [passId]: image }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not generate QR code.");
    } finally {
      setGeneratingQr(null);
    }
  }

  return (
    <main className="workspace">
      <header>
        <Link href="/" className="wordmark"><span className="brand-mark"><Ticket size={18} /></span>pass<span className="lime">.</span></Link>
        <WalletMultiButton className="wallet-connect" />
      </header>
      <section className="workspace-content">
        <Link href="/" className="back-link"><ArrowLeft size={14} /> Back to explore</Link>
        <div className="eyebrow">YOUR EXPERIENCES</div>
        <h1>My <em>Passes.</em></h1>
        <p className="workspace-lead">Your tickets, ready when you are. QR codes refresh and expire after 45 seconds.</p>
        {(demoPasses.length > 0 || demoWalletError || demoPurchaseMessage) && (
          <section className="demo-wallet">
            <div className="demo-wallet-heading">
              <div>
                <span className="demo-wallet-badge">DEMO WALLET · THIS BROWSER</span>
                <h2>Your resale <em>preview.</em></h2>
                <p>These passes and rotating QR codes are simulated. They are not on-chain assets and do not grant event admission.</p>
              </div>
              <span className="demo-wallet-mode">PREVIEW ONLY</span>
            </div>
            {demoPurchaseMessage && <p className="demo-purchase-success" role="status">{demoPurchaseMessage}</p>}
            {demoWalletError && <p className="notice" role="alert">{demoWalletError}</p>}
            <div className="demo-pass-list">
              {demoPasses.map(pass => {
                const qr = demoQr[pass.passId];
                const secondsLeft = qr ? Math.max(0, Math.ceil((qr.expiresAt - clock) / 1000)) : 0;
                return (
                  <article className="demo-pass-card" key={pass.passId}>
                    <img src={pass.imageUrl} alt="" />
                    <div className="demo-pass-info">
                      <small>{pass.category} · SIMULATED RESALE</small>
                      <h3>{pass.title}</h3>
                      <p>{pass.location} · {pass.section}</p>
                      <p>Sample seller: {pass.seller}</p>
                      <span className="demo-pass-status">DEMO PURCHASE · {new Date(pass.purchasedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}</span>
                      <div className="demo-pass-qr">
                        {qr && <img src={qr.image} alt="Simulated rotating QR preview, not valid for admission" />}
                        <div>
                          <b>{qr ? `Refreshes in ${secondsLeft}s` : "Preparing demo QR…"}</b>
                          <small>Changes every 45 seconds · preview only</small>
                          <small>Demo price: ${(pass.priceMinor / 100).toFixed(2)} · no payment collected</small>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}
        {!connected && <div className="empty-panel">Connect the wallet you used at checkout to view your passes.</div>}
        {connected && !authenticatedWallet && (
          <div className="empty-panel">
            <p>Sign a message with your wallet to securely access your passes.</p>
            <button className="button-primary" disabled={signingIn || !signMessage} onClick={signIn}>
              {signingIn ? "Signing in…" : "Sign in with wallet"}
            </button>
          </div>
        )}
        {error && <p className="notice">{error}</p>}
        {loading && <div className="empty-panel">Loading your passes…</div>}
        {authenticatedWallet && (
          <>
            <div className="pass-list">
              {passes.map(pass => (
                <article className="pass-item" key={pass.id}>
                  <img src={pass.event.imageUrl} alt="" />
                  <div className="pass-info">
                    <small>{new Date(pass.event.startsAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}</small>
                    <h2>{pass.event.title}</h2>
                    <p>{pass.event.city}, {pass.event.country} · {pass.event.venue || "Venue details soon"}</p>
                    <span className={`status ${pass.status.toLowerCase()}`}>{pass.status.replace("_", " ")}</span>
                    {pass.chainAsset && <p className="chain-proof">Metaplex Core asset · <a href={`https://explorer.solana.com/address/${pass.chainAsset}?cluster=devnet`} target="_blank" rel="noreferrer">{pass.chainAsset.slice(0, 6)}…{pass.chainAsset.slice(-6)}</a></p>}
                    {pass.status === "ACTIVE" && (
                      <button className="button-primary" disabled={generatingQr === pass.id} onClick={() => showQr(pass.id)}>
                        {generatingQr === pass.id ? "Generating…" : "Generate entry QR"}
                      </button>
                    )}
                    {qr[pass.id] && <div className="qr-display"><img src={qr[pass.id]} alt="Short-lived entry QR code" /><small>Refresh before entry if it expires.</small></div>}
                  </div>
                </article>
              ))}
            </div>
            {!loading && passes.length === 0 && <div className="empty-panel">No passes found for this wallet yet.</div>}
          </>
        )}
      </section>
    </main>
  );
}
