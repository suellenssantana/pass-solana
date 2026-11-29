"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import QRCode from "qrcode";
import { ArrowLeft, Ticket } from "lucide-react";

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
