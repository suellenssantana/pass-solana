import { NextResponse } from "next/server";
import { DEVNET_USDC_MINT, PASS_PROGRAM_ID } from "@/lib/pass-program";
import { PublicKey } from "@solana/web3.js";

export async function GET() {
  const treasury = process.env.SOLANA_TREASURY_ADDRESS;
  const appUrl = process.env.APP_URL;
  if (!PASS_PROGRAM_ID || !treasury || !appUrl) {
    return NextResponse.json({ configured: false }, { status: 503 });
  }
  try {
    const appOrigin = new URL(appUrl);
    if (!["http:", "https:"].includes(appOrigin.protocol)
      || (process.env.NODE_ENV === "production" && appOrigin.protocol !== "https:")) {
      return NextResponse.json({ error: "APP_URL must use HTTPS in production" }, { status: 503 });
    }
    return NextResponse.json({
      configured: true,
      cluster: "devnet",
      programId: PASS_PROGRAM_ID.toBase58(),
      treasury: new PublicKey(treasury).toBase58(),
      usdcMint: DEVNET_USDC_MINT.toBase58(),
      metadataBaseUrl: appOrigin.origin,
    });
  } catch {
    return NextResponse.json({ error: "Invalid Devnet treasury configuration" }, { status: 503 });
  }
}
