"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import QRCode from "qrcode";
import { Transaction } from "@solana/web3.js";
import { ArrowLeft, Ticket, Tag, X } from "lucide-react";
import {
  authenticateDemoWallet,
  cancelDemoListing as cancelMockListing,
  clearDemoWalletSession,
  createDemoQrPayload,
  hasDemoWalletSession,
  listDemoPass as listMockPass,
  readDemoPasses,
  type DemoPass,
} from "@/lib/demo-marketplace";
import "../demo-wallet.css";

type PassItem = {
  id: string;
  status: string;
  chainAsset: string | null;
  event: {
    title: string;
    city: string;
    country: string;
    startsAt: string;
    imageUrl: string;
    venue: string | null;
  };
  resaleListings: { id: string; priceMinor: number }[];
};

export default function MyPassesPage() {
  const { publicKey, connected, signMessage, signTransaction } = useWallet();
  const { connection } = useConnection();
  const [passes, setPasses] = useState<PassItem[]>([]);
  const [qr, setQr] = useState<Record<string, { image: string; expiresAt: number }>>({});
  const [authenticatedWallet, setAuthenticatedWallet] = useState<string | null>(null);
  const [demoOnly, setDemoOnly] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [resaleBusy, setResaleBusy] = useState<string | null>(null);
  const [listingPrices, setListingPrices] = useState<Record<string, string>>({});
  const [demoPasses, setDemoPasses] = useState<DemoPass[]>([]);
  const [demoQr, setDemoQr] = useState<Record<string, { image: string; expiresAt: number }>>({});
  const [demoWalletError, setDemoWalletError] = useState("");
  const [demoPurchaseMessage, setDemoPurchaseMessage] = useState("");
  const [resalePurchaseMessage, setResalePurchaseMessage] = useState("");
  const [clock, setClock] = useState(Date.now());

  useEffect(() => {
    const activeDemoPasses = demoPasses.filter(pass => pass.resalePriceMinor === null);
    if (activeDemoPasses.length === 0) {
      setDemoQr({});
      return;
    }
    let cancelled = false;
    let generating = false;
    async function refreshDemoQrs() {
      if (generating) return;
      generating = true;
      try {
        const entries = await Promise.all(activeDemoPasses.map(async pass => {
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
    return () => {
      cancelled = true;
      window.clearInterval(refreshTimer);
    };
  }, [demoPasses]);

  useEffect(() => {
    let cancelled = false;
    const wallet = publicKey?.toBase58();
    setPasses([]);
    setQr({});
    setDemoPasses([]);
    setDemoQr({});
    setDemoPurchaseMessage("");
    setResalePurchaseMessage("");
    setAuthenticatedWallet(null);
    setDemoOnly(false);
    setError("");
    setDemoWalletError("");

    if (!wallet) return () => { cancelled = true; };
    const walletAddress = wallet;

    if (hasDemoWalletSession(walletAddress)) {
      setDemoOnly(true);
      setAuthenticatedWallet(walletAddress);
      setPasses([]);
      loadDemoWallet(walletAddress, true);
      setLoading(false);
      return () => { cancelled = true; };
    }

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
          loadDemoWallet(walletAddress);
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

  useEffect(() => {
    if (!authenticatedWallet || authenticatedWallet !== publicKey?.toBase58()) return;
    let cancelled = false;
    let refreshing = false;
    async function refreshEntryQrs() {
      if (refreshing) return;
      refreshing = true;
      try {
        const activePasses = passes.filter(pass => pass.status === "ACTIVE" && pass.chainAsset);
        const entries = await Promise.all(activePasses.map(async pass => {
          const response = await fetch(`/api/passes/${pass.id}/qr`, { method: "POST" });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || "Could not refresh entry QR.");
          const image = await QRCode.toDataURL(data.token, { width: 280, margin: 2 });
          return [pass.id, { image, expiresAt: new Date(data.expiresAt).getTime() }] as const;
        }));
        if (!cancelled) setQr(Object.fromEntries(entries));
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "Could not refresh entry QR.");
      } finally {
        refreshing = false;
      }
    }
    void refreshEntryQrs();
    const refreshTimer = window.setInterval(() => void refreshEntryQrs(), 45_000);
    const clockTimer = window.setInterval(() => setClock(Date.now()), 1_000);
    return () => {
      cancelled = true;
      window.clearInterval(refreshTimer);
      window.clearInterval(clockTimer);
    };
  }, [authenticatedWallet, publicKey, passes]);

  function loadDemoWallet(wallet: string, demoMode = false) {
    try {
      const savedDemoPasses = readDemoPasses(wallet);
      setDemoPasses(savedDemoPasses);
      const purchaseId = new URLSearchParams(window.location.search).get("demoPurchase");
      if (purchaseId && savedDemoPasses.some(pass => pass.passId === purchaseId)) {
        setDemoPurchaseMessage("Demo purchase complete. Your simulated pass is now in this browser's demo wallet.");
      }
      if (!demoMode && new URLSearchParams(window.location.search).get("resalePurchase") === "1") {
        setResalePurchaseMessage("Resale purchase confirmed on Solana Devnet. Your pass is now in your private wallet.");
      }
    } catch (cause) {
      setDemoWalletError(cause instanceof Error ? cause.message : "Could not load the demo wallet.");
    }
  }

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
      clearDemoWalletSession();
      setDemoOnly(false);
      setAuthenticatedWallet(wallet);
      setPasses(data.passes ?? []);
      loadDemoWallet(wallet);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Wallet sign-in failed.");
    } finally {
      setSigningIn(false);
    }
  }

  async function signInToDemoWallet() {
    const walletKey = publicKey;
    if (!walletKey || !signMessage) {
      setError("Connect a wallet that supports message signing to enter demo mode.");
      return;
    }

    setSigningIn(true);
    setError("");
    try {
      const wallet = walletKey.toBase58();
      await authenticateDemoWallet(wallet, signMessage);
      setDemoOnly(true);
      setAuthenticatedWallet(wallet);
      setPasses([]);
      loadDemoWallet(wallet, true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Demo wallet authentication failed.");
    } finally {
      setSigningIn(false);
    }
  }

  async function submitWalletTransaction(url: string, method: "POST" | "PUT", body: object) {
    if (!publicKey || !signTransaction) throw new Error("Connect a wallet that supports transaction signing.");
    const preparedResponse = await fetch(url, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const prepared = await preparedResponse.json();
    if (!preparedResponse.ok) throw new Error(prepared.error || "Could not prepare the Solana transaction.");
    const transaction = Transaction.from(Uint8Array.from(atob(prepared.transaction), char => char.charCodeAt(0)));
    const signed = await signTransaction(transaction);
    const signature = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: false, preflightCommitment: "confirmed" });
    const confirmation = await connection.confirmTransaction({
      signature,
      blockhash: signed.recentBlockhash!,
      lastValidBlockHeight: prepared.lastValidBlockHeight,
    }, "finalized");
    if (confirmation.value.err) throw new Error("Solana rejected this resale transaction.");
    return signature;
  }

  async function reloadPasses() {
    const response = await fetch("/api/passes");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not refresh your passes.");
    setPasses(data.passes ?? []);
  }

  function parseListingPrice(passId: string): number | null {
    const enteredPrice = Number(listingPrices[passId]);
    const priceMinor = Math.round(enteredPrice * 100);
    if (!Number.isFinite(enteredPrice) || enteredPrice <= 0 || !Number.isSafeInteger(priceMinor) || Math.abs(enteredPrice * 100 - priceMinor) > 0.000001) {
      setError("Enter a resale price greater than $0.00 USD.");
      return null;
    }
    return priceMinor;
  }

  async function listPass(passId: string) {
    const priceMinor = parseListingPrice(passId);
    if (priceMinor === null) return;
    setResaleBusy(passId);
    setError("");
    try {
      const signature = await submitWalletTransaction(`/api/passes/${passId}/resale`, "POST", { priceMinor });
      const response = await fetch(`/api/passes/${passId}/resale`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ priceMinor, signature }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not confirm your resale listing.");
      await reloadPasses();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not list this pass for resale.");
    } finally {
      setResaleBusy(null);
    }
  }

  function listDemoTicket(passId: string) {
    const wallet = authenticatedWallet;
    const priceMinor = parseListingPrice(`demo:${passId}`);
    if (!wallet || priceMinor === null) return;
    setResaleBusy(`demo:${passId}`);
    setError("");
    try {
      listMockPass(passId, wallet, priceMinor);
      setDemoPasses(readDemoPasses(wallet));
      setResalePurchaseMessage("Demo resale listing created in this browser. No payment or on-chain transaction occurred.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not list this demo pass.");
    } finally {
      setResaleBusy(null);
    }
  }

  function cancelDemoTicketListing(passId: string) {
    const wallet = authenticatedWallet;
    if (!wallet) return;
    setResaleBusy(`demo:${passId}`);
    setError("");
    try {
      cancelMockListing(passId, wallet);
      setDemoPasses(readDemoPasses(wallet));
      setResalePurchaseMessage("Demo resale listing cancelled in this browser. No on-chain transaction occurred.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not cancel this demo listing.");
    } finally {
      setResaleBusy(null);
    }
  }

  async function cancelResale(passId: string) {
    setResaleBusy(passId);
    setError("");
    try {
      const signature = await submitWalletTransaction(`/api/passes/${passId}/resale/cancel`, "POST", {});
      const response = await fetch(`/api/passes/${passId}/resale/cancel`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ signature }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not cancel this resale listing.");
      await reloadPasses();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not cancel this resale listing.");
    } finally {
      setResaleBusy(null);
    }
  }

  const hasPrivateWalletAccess = authenticatedWallet !== null && authenticatedWallet === publicKey?.toBase58();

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
        {hasPrivateWalletAccess && resalePurchaseMessage && <p className="demo-purchase-success" role="status">{resalePurchaseMessage}</p>}
        {hasPrivateWalletAccess && (demoPasses.length > 0 || demoWalletError || demoPurchaseMessage) && (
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
                      {pass.resalePriceMinor !== null ? (
                        <div className="resale-management">
                          <p><Tag size={14} /> Demo listing · ${(pass.resalePriceMinor / 100).toFixed(2)} USD</p>
                          <button
                            className="button-secondary"
                            disabled={resaleBusy === `demo:${pass.passId}`}
                            onClick={() => cancelDemoTicketListing(pass.passId)}
                          >
                            <X size={14} /> {resaleBusy === `demo:${pass.passId}` ? "Cancelling…" : "Cancel demo listing"}
                          </button>
                        </div>
                      ) : (
                        <div className="resale-management">
                          <label htmlFor={`demo-resale-price-${pass.passId}`}>Demo resale price (USD)</label>
                          <div className="resale-actions">
                            <input
                              id={`demo-resale-price-${pass.passId}`}
                              type="number"
                              min="0.01"
                              step="0.01"
                              inputMode="decimal"
                              placeholder="Price (USD)"
                              value={listingPrices[`demo:${pass.passId}`] ?? ""}
                              onChange={event => setListingPrices(current => ({ ...current, [`demo:${pass.passId}`]: event.target.value }))}
                            />
                            <button
                              className="button-secondary"
                              disabled={resaleBusy === `demo:${pass.passId}`}
                              onClick={() => listDemoTicket(pass.passId)}
                            >
                              <Tag size={14} /> {resaleBusy === `demo:${pass.passId}` ? "Listing…" : "List demo pass"}
                            </button>
                          </div>
                        </div>
                      )}
                      <div className="demo-pass-qr">
                        {qr && <img src={qr.image} alt="Simulated rotating QR preview, not valid for admission" />}
                        <div>
                          <b>{qr ? `Refreshes in ${secondsLeft}s` : "Preparing demo QR…"}</b>
                          <small>Changes every 45 seconds · preview only, not valid for entry</small>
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
            <p>Sign in with your wallet to access database-backed tickets, or use the local demo mode to preview simulated passes.</p>
            <button className="button-primary" disabled={signingIn || !signMessage} onClick={signIn}>
              {signingIn ? "Signing in…" : "Sign in to my wallet"}
            </button>
            <button className="button-secondary" disabled={signingIn || !signMessage} onClick={() => void signInToDemoWallet()}>
              {signingIn ? "Verifying wallet…" : "Enter demo mode"}
            </button>
          </div>
        )}
        {hasPrivateWalletAccess && demoOnly && (
          <div className="demo-purchase-success">
            <p role="status">Demo-only access: this wallet signature was verified in your browser. Database tickets are not loaded in demo mode.</p>
            <button className="button-secondary" disabled={signingIn} onClick={() => void signIn()}>
              {signingIn ? "Signing in…" : "Load real wallet passes"}
            </button>
          </div>
        )}
        {error && <p className="notice">{error}</p>}
        {loading && <div className="empty-panel">Loading your passes…</div>}
        {hasPrivateWalletAccess && (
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
                    {pass.status === "LISTED" && (
                      <div className="resale-management">
                        <p><Tag size={14} /> Listed for {((pass.resaleListings[0]?.priceMinor ?? 0) / 100).toFixed(2)} USDC.</p>
                        <button className="button-secondary" disabled={resaleBusy === pass.id} onClick={() => cancelResale(pass.id)}>
                          <X size={14} /> {resaleBusy === pass.id ? "Cancelling…" : "Cancel listing"}
                        </button>
                      </div>
                    )}
                    {pass.status === "ACTIVE" && pass.chainAsset && (
                      <div className="resale-management">
                        <label htmlFor={`resale-price-${pass.id}`}>Resell in USDC</label>
                        <div className="resale-actions">
                          <input
                            id={`resale-price-${pass.id}`}
                            type="number"
                            min="0.01"
                            step="0.01"
                            inputMode="decimal"
                            placeholder="Price (USD)"
                            value={listingPrices[pass.id] ?? ""}
                            onChange={event => setListingPrices(current => ({ ...current, [pass.id]: event.target.value }))}
                          />
                          <button className="button-secondary" disabled={resaleBusy === pass.id} onClick={() => listPass(pass.id)}>
                            <Tag size={14} /> {resaleBusy === pass.id ? "Listing…" : "List for resale"}
                          </button>
                        </div>
                      </div>
                    )}
                    {qr[pass.id] && (
                      <div className="qr-display">
                        <img src={qr[pass.id].image} alt="Short-lived entry QR code" />
                        <small>Refreshes in {Math.max(0, Math.ceil((qr[pass.id].expiresAt - clock) / 1000))}s · expires after 45 seconds.</small>
                      </div>
                    )}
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
