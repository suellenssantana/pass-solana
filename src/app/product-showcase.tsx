"use client";

import { useEffect, useState } from "react";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Check, Compass, QrCode, ScanLine, ShieldCheck, Sparkles, Ticket, WalletCards } from "lucide-react";
import QRCode from "qrcode";
import { createDemoQrPayload } from "@/lib/demo-marketplace";
import "./product-showcase.css";

const steps = [
  { id: "discover", label: "Discover", icon: Compass },
  { id: "resale", label: "Buy or resell", icon: ArrowDownLeft },
  { id: "wallet", label: "Your wallet", icon: WalletCards },
  { id: "checkin", label: "Check in", icon: ScanLine },
] as const;

export function ProductShowcase() {
  const [activeStep, setActiveStep] = useState<(typeof steps)[number]["id"]>("discover");
  const [qrImage, setQrImage] = useState("");
  const [qrExpiresAt, setQrExpiresAt] = useState(0);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (activeStep !== "wallet") return;
    let cancelled = false;
    async function refreshPreviewQr() {
      const expiry = Date.now() + 45_000;
      const token = createDemoQrPayload("showcase-preview", expiry);
      const image = await QRCode.toDataURL(token, { width: 220, margin: 1 });
      if (!cancelled) {
        setQrImage(image);
        setQrExpiresAt(expiry);
      }
    }
    void refreshPreviewQr();
    const refreshTimer = window.setInterval(() => void refreshPreviewQr(), 45_000);
    const clockTimer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => {
      cancelled = true;
      window.clearInterval(refreshTimer);
      window.clearInterval(clockTimer);
    };
  }, [activeStep]);

  const secondsLeft = Math.max(0, Math.ceil((qrExpiresAt - now) / 1000));

  return (
    <section className="product-showcase" id="product-preview">
      <div className="showcase-intro">
        <div className="eyebrow"><Sparkles size={13} /> PRODUCT PREVIEW</div>
        <h2>From the first tap<br />to <em>the front row.</em></h2>
        <p>One simple journey for fans to discover events, trade passes, keep tickets in their wallet, and get through the gate.</p>
        <div className="showcase-note"><ShieldCheck size={16} /> Interactive demo · no payment or admission</div>
      </div>
      <div className="showcase-demo">
        <div className="showcase-step-tabs" role="tablist" aria-label="PASS product journey">
          {steps.map((step, index) => {
            const Icon = step.icon;
            return (
              <button
                key={step.id}
                className={activeStep === step.id ? "active" : ""}
                role="tab"
                aria-selected={activeStep === step.id}
                onClick={() => setActiveStep(step.id)}
              >
                <span>{String(index + 1).padStart(2, "0")}</span><Icon size={15} />{step.label}
              </button>
            );
          })}
        </div>
        <div className="showcase-screen" role="tabpanel">
          <div className="screen-topline"><span>pass<span className="lime">.</span></span><span className="screen-demo-pill">DEMO</span></div>
          {activeStep === "discover" && (
            <div className="preview-discover">
              <div className="preview-copy"><small>YOUR NEXT LIVE MOMENT</small><h3>Feel the<br /><em>energy.</em></h3><span>Find a moment worth keeping.</span></div>
              <img src="https://images.unsplash.com/photo-1506157786151-b8491531f063?auto=format&fit=crop&w=1000&q=85" alt="" />
              <div className="preview-event-chip"><span>FAN LISTING · DEMO</span><b>Shakira Live</b><small>Floor · $165.00</small></div>
            </div>
          )}
          {activeStep === "resale" && (
            <div className="preview-resale">
              <div className="preview-status"><Check size={15} /> DEMO PURCHASE COMPLETE</div>
              <Ticket size={32} />
              <h3>Your next moment is yours.</h3>
              <p>Sample listing · Shakira Live</p>
              <div className="preview-order-row"><span>Sample seller</span><b>Taylor · demo seller</b></div>
              <div className="preview-order-row"><span>Ticket area</span><b>Floor · demo listing</b></div>
              <div className="preview-order-row"><span>Demo total</span><b>$165.00</b></div>
              <small>No payment was collected. This is not a real ticket.</small>
            </div>
          )}
          {activeStep === "wallet" && (
            <div className="preview-wallet">
              <div className="preview-ticket-top"><div><small>YOUR PASS · DEMO</small><h3>Shakira Live</h3><span>Floor · Sample listing</span></div><Ticket size={20} /></div>
              <div className="preview-qr-frame">
                {qrImage ? <img src={qrImage} alt="Rotating demo QR code, not valid for entry" /> : <div className="preview-qr-placeholder"><QrCode size={38} /></div>}
                <span>PREVIEW ONLY</span>
              </div>
              <b className="preview-qr-countdown">{qrImage ? `Rotates in ${secondsLeft}s` : "Preparing rotating QR…"}</b>
              <small>This QR is illustrative and cannot be scanned for entry.</small>
            </div>
          )}
          {activeStep === "checkin" && (
            <div className="preview-checkin">
              <div className="scanner-frame"><span /><span /><span /><span /><QrCode size={82} /></div>
              <div className="preview-checkin-success"><span><Check size={18} /></span><div><small>CHECK-IN PREVIEW</small><b>You're on the list.</b><p>Quick scan. Clear entry status.</p></div></div>
              <small>Illustrative scanner screen · no live validation</small>
            </div>
          )}
          <div className="showcase-screen-footer"><span><span className="live-dot" /> PASS PRODUCT WALKTHROUGH</span><span>{String(steps.findIndex(step => step.id === activeStep) + 1).padStart(2, "0")} / 04</span></div>
        </div>
        <div className="showcase-steps-caption">
          <span>Discover moments</span><ArrowRight size={14} /><span>Trade with fans</span><ArrowRight size={14} /><span>Carry your Pass</span><ArrowRight size={14} /><span>Walk right in</span>
        </div>
        <a className="showcase-try-link" href="#marketplace">Try the resale demo <ArrowUpRight size={15} /></a>
      </div>
    </section>
  );
}
