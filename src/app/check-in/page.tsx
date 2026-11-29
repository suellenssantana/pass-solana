"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { Transaction } from "@solana/web3.js";
import { BrowserQRCodeReader, type IScannerControls } from "@zxing/browser";
import { ArrowLeft, Camera, ScanLine, Ticket } from "lucide-react";
import "../workspace.css";

function encodeSignature(signature: Uint8Array) {
  let binary = "";
  for (const byte of signature) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export default function CheckInPage() {
  const { connection } = useConnection();
  const { publicKey, signMessage, sendTransaction } = useWallet();
  const [token, setToken] = useState("");
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const scannerRef = useRef<IScannerControls | null>(null);

  useEffect(() => () => scannerRef.current?.stop(), []);

  async function startScanner() {
    const video = videoRef.current;
    if (!video || !navigator.mediaDevices?.getUserMedia) {
      setResult("Camera scanning requires a supported browser and a secure HTTPS connection.");
      return;
    }

    setResult("Point the camera at the attendee's active QR code.");
    setScanning(true);
    try {
      const reader = new BrowserQRCodeReader();
      scannerRef.current = await reader.decodeFromVideoDevice(undefined, video, (code, _error, controls) => {
        if (!code) return;
        controls.stop();
        scannerRef.current = null;
        setScanning(false);
        setToken(code.getText());
        setResult("QR captured. Verify the attendee's ticket to continue.");
      });
    } catch (error) {
      scannerRef.current?.stop();
      scannerRef.current = null;
      setScanning(false);
      setResult(error instanceof Error ? `Camera unavailable: ${error.message}` : "Camera access was denied or unavailable.");
    }
  }

  function stopScanner() {
    scannerRef.current?.stop();
    scannerRef.current = null;
    setScanning(false);
  }

  async function ensureOrganizerSession(wallet: string) {
    const sessionResponse = await fetch("/api/auth/session");
    const session = await sessionResponse.json();
    if (session.authenticated && session.wallet === wallet) return;
    if (!publicKey || !signMessage) throw new Error("Connect a wallet that supports message signing.");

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

  async function redeem() {
    if (!publicKey || !sendTransaction) {
      setResult("Connect the organizer wallet for this event.");
      return;
    }
    if (!token.trim()) {
      setResult("Paste the attendee's rotating QR token.");
      return;
    }
    setBusy(true);
    setResult("");
    try {
      await ensureOrganizerSession(publicKey.toBase58());
      const preparedResponse = await fetch("/api/check-in/prepare", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: token.trim() }),
      });
      const prepared = await preparedResponse.json();
      if (!preparedResponse.ok) throw new Error(prepared.error || "Could not prepare on-chain check-in.");

      const bytes = Uint8Array.from(atob(prepared.transaction), character => character.charCodeAt(0));
      const transaction = Transaction.from(bytes);
      const signature = await sendTransaction(transaction, connection);
      const confirmation = await connection.confirmTransaction({
        signature,
        blockhash: prepared.blockhash,
        lastValidBlockHeight: prepared.lastValidBlockHeight,
      }, "finalized");
      if (confirmation.value.err) throw new Error("Solana rejected this ticket redemption.");

      const response = await fetch("/api/check-in/confirm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ passId: prepared.passId, signature }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not record ticket check-in.");
      setResult(`✓ On-chain entry confirmed · ${data.event}`);
      setToken("");
    } catch (error) {
      setResult(error instanceof Error ? error.message : "Could not reach the check-in service.");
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
        <div className="eyebrow">ORGANIZER TOOLS · SOLANA DEVNET</div>
        <h1>Entry <em>verification.</em></h1>
        <p className="workspace-lead">Connect the event organizer wallet, then redeem the attendee's short-lived QR token on-chain.</p>
        <div className="scanner-panel">
          <ScanLine size={32} />
          <video className="camera-preview" ref={videoRef} autoPlay muted playsInline hidden={!scanning} />
          <button className="button-secondary" disabled={busy} onClick={scanning ? stopScanner : startScanner}>
            <Camera size={15} /> {scanning ? "Stop camera" : "Scan QR with camera"}
          </button>
          <label>Rotating QR token<input value={token} onChange={event => setToken(event.target.value)} placeholder="Paste token from the attendee's pass" /></label>
          <button className="button-primary" disabled={busy || !publicKey || !token.trim()} onClick={redeem}>
            {busy ? "Confirming on Solana…" : "Verify and redeem ticket"}
          </button>
          {result && <p className={result.startsWith("✓") ? "success-result" : "notice"}>{result}</p>}
        </div>
        <small className="fine-print">This transaction permanently freezes the redeemed Core asset. The organizer wallet needs Devnet SOL for transaction fees. Camera scanning requires HTTPS and camera permission; pasting the token is also supported.</small>
      </section>
    </main>
  );
}
