"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Clock3, Ticket } from "lucide-react";
import "../../workspace.css";
export function CheckoutStatus({ sessionId }: { sessionId: string }) {
 const [status,setStatus]=useState("PENDING"),[count,setCount]=useState(0),[error,setError]=useState("");
 useEffect(()=>{if(!sessionId)return;let active=true;const check=async()=>{try{const r=await fetch("/api/checkout/status?session_id="+encodeURIComponent(sessionId));const d=await r.json();if(!r.ok)throw new Error(d.error);if(active){setStatus(d.status);setCount(d.passCount);setError("");}}catch(e){if(active)setError(e instanceof Error?e.message:"Could not confirm checkout");}};check();const timer=setInterval(check,3000);return()=>{active=false;clearInterval(timer);};},[sessionId]);
 return <main className="workspace"><header><Link href="/" className="wordmark"><span className="brand-mark"><Ticket size={18}/></span>pass<span className="lime">.</span></Link></header><section className="workspace-content"><div className="eyebrow">CHECKOUT</div>{status==="PAID"?<><CheckCircle2 size={42} color="#b5f36b"/><h1>You're <em>in.</em></h1><p className="workspace-lead">{count} Pass {count===1?"is":"es are"} now in your collection.</p><Link className="button-primary" href="/my-passes">View My Passes</Link></>:<><Clock3 size={42} color="#b5f36b"/><h1>Confirming your <em>Pass.</em></h1><p className="workspace-lead">We're waiting for the secure payment confirmation from the checkout provider. This page will update automatically.</p>{error&&<p className="notice">{error}</p>}<span className="status">{status}</span><p><Link href="/my-passes">Open My Passes</Link></p></>}</section></main>;
}
