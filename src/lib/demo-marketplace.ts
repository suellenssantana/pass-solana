import { PublicKey } from "@solana/web3.js";
import nacl from "tweetnacl";

export type DemoListing = {
  id: string;
  demoPassId?: string;
  title: string;
  category: "NFL" | "NBA" | "Tennis" | "Music";
  location: string;
  dateLabel: string;
  venue: string;
  section: string;
  seller: string;
  priceMinor: number;
  imageUrl: string;
};

export type DemoPass = DemoListing & {
  passId: string;
  purchasedAt: string;
  ownerWallet: string;
  resalePriceMinor: number | null;
};

export const demoListings: DemoListing[] = [
  {
    id: "nfl-game-day-demo",
    title: "NFL Game Day",
    category: "NFL",
    location: "United States",
    dateLabel: "Illustrative listing · date not announced",
    venue: "Stadium details not set",
    section: "Lower bowl · demo listing",
    seller: "Jordan · demo seller",
    priceMinor: 18500,
    imageUrl: "https://images.unsplash.com/photo-1504016798967-59a258e9386d?auto=format&fit=crop&w=1200&q=85",
  },
  {
    id: "nba-courtside-demo",
    title: "NBA Courtside Night",
    category: "NBA",
    location: "United States",
    dateLabel: "Illustrative listing · date not announced",
    venue: "Arena details not set",
    section: "Courtside · demo listing",
    seller: "Alex · demo seller",
    priceMinor: 32000,
    imageUrl: "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=1200&q=85",
  },
  {
    id: "tennis-grand-slam-demo",
    title: "Grand Slam Tennis",
    category: "Tennis",
    location: "Global",
    dateLabel: "Illustrative listing · date not announced",
    venue: "Court details not set",
    section: "Center court · demo listing",
    seller: "Sam · demo seller",
    priceMinor: 24000,
    imageUrl: "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=1200&q=85",
  },
  {
    id: "shakira-live-demo",
    title: "Shakira Live",
    category: "Music",
    location: "Global",
    dateLabel: "Illustrative listing · date not announced",
    venue: "Venue details not set",
    section: "Floor · demo listing",
    seller: "Taylor · demo seller",
    priceMinor: 16500,
    imageUrl: "https://images.unsplash.com/photo-1506157786151-b8491531f063?auto=format&fit=crop&w=1200&q=85",
  },
];

const storageKey = "pass-demo-wallet-v2";
const demoSessionKey = "pass-demo-session-v1";

export async function authenticateDemoWallet(
  walletAddress: string,
  signMessage: (message: Uint8Array) => Promise<Uint8Array>,
): Promise<void> {
  const nonceBytes = window.crypto.getRandomValues(new Uint8Array(24));
  const nonce = Array.from(nonceBytes, byte => byte.toString(16).padStart(2, "0")).join("");
  const message = new TextEncoder().encode([
    "Sign in to the PASS browser demo",
    `Wallet: ${walletAddress}`,
    `Nonce: ${nonce}`,
  ].join("\n"));
  const signature = await signMessage(message);
  let publicKey: PublicKey;
  try {
    publicKey = new PublicKey(walletAddress);
  } catch {
    throw new Error("The connected wallet address is invalid.");
  }
  if (!nacl.sign.detached.verify(message, signature, publicKey.toBytes())) {
    throw new Error("The demo wallet signature is invalid.");
  }
  window.sessionStorage.setItem(demoSessionKey, JSON.stringify({
    walletAddress,
    expiresAt: Date.now() + 30 * 60 * 1000,
  }));
}

export function hasDemoWalletSession(walletAddress: string): boolean {
  const stored = window.sessionStorage.getItem(demoSessionKey);
  if (!stored) return false;
  try {
    const session: unknown = JSON.parse(stored);
    if (session && typeof session === "object"
      && "walletAddress" in session
      && session.walletAddress === walletAddress
      && "expiresAt" in session
      && typeof session.expiresAt === "number"
      && session.expiresAt > Date.now()) return true;
  } catch {
    window.sessionStorage.removeItem(demoSessionKey);
    return false;
  }
  window.sessionStorage.removeItem(demoSessionKey);
  return false;
}

export function clearDemoWalletSession(): void {
  window.sessionStorage.removeItem(demoSessionKey);
}

function readAllDemoPasses(): DemoPass[] {
  const stored = window.localStorage.getItem(storageKey);
  if (!stored) return [];

  const parsed: unknown = JSON.parse(stored);
  if (!Array.isArray(parsed) || !parsed.every(isDemoPass)) {
    throw new Error("Demo wallet data is invalid. Clear this browser's demo wallet and try again.");
  }
  return parsed;
}

function saveDemoPasses(passes: DemoPass[]) {
  window.localStorage.setItem(storageKey, JSON.stringify(passes));
}

export function readDemoPasses(ownerWallet: string): DemoPass[] {
  return readAllDemoPasses().filter(pass => pass.ownerWallet === ownerWallet);
}

export function readDemoListings(): DemoPass[] {
  return readAllDemoPasses().filter(pass => pass.resalePriceMinor !== null);
}

export function createDemoPass(listing: DemoListing, ownerWallet: string): DemoPass {
  const pass: DemoPass = {
    ...listing,
    passId: window.crypto.randomUUID(),
    purchasedAt: new Date().toISOString(),
    ownerWallet,
    resalePriceMinor: null,
  };
  saveDemoPasses([pass, ...readAllDemoPasses()]);
  return pass;
}

export function listDemoPass(passId: string, ownerWallet: string, priceMinor: number): void {
  if (!Number.isSafeInteger(priceMinor) || priceMinor <= 0) throw new Error("Enter a demo listing price greater than zero.");
  updateDemoPass(passId, ownerWallet, pass => {
    if (pass.resalePriceMinor !== null) throw new Error("This demo pass is already listed.");
    return { ...pass, resalePriceMinor: priceMinor };
  });
}

export function cancelDemoListing(passId: string, ownerWallet: string): void {
  updateDemoPass(passId, ownerWallet, pass => {
    if (pass.resalePriceMinor === null) throw new Error("This demo pass is not listed.");
    return { ...pass, resalePriceMinor: null };
  });
}

export function buyDemoPass(passId: string, buyerWallet: string): void {
  const listing = readAllDemoPasses().find(pass => pass.passId === passId);
  if (!listing || listing.resalePriceMinor === null) throw new Error("This demo listing is no longer available.");
  if (listing.ownerWallet === buyerWallet) throw new Error("You cannot buy your own demo listing.");
  updateDemoPass(passId, listing.ownerWallet, pass => ({
    ...pass,
    ownerWallet: buyerWallet,
    purchasedAt: new Date().toISOString(),
    resalePriceMinor: null,
  }));
}

function updateDemoPass(passId: string, ownerWallet: string, update: (pass: DemoPass) => DemoPass): void {
  const passes = readAllDemoPasses();
  const index = passes.findIndex(pass => pass.passId === passId && pass.ownerWallet === ownerWallet);
  if (index < 0) throw new Error("Demo pass not found for this wallet.");
  passes[index] = update(passes[index]);
  saveDemoPasses(passes);
}

export function createDemoQrPayload(passId: string, expiresAt: number): string {
  const nonce = window.crypto.getRandomValues(new Uint8Array(24));
  const randomPart = Array.from(nonce, byte => byte.toString(16).padStart(2, "0")).join("");
  return `PASS-DEMO-QR:${passId}:${randomPart}:${expiresAt}`;
}

function isDemoPass(value: unknown): value is DemoPass {
  if (!value || typeof value !== "object") return false;
  const pass = value as Record<string, unknown>;
  return typeof pass.passId === "string"
    && typeof pass.purchasedAt === "string"
    && typeof pass.id === "string"
    && typeof pass.title === "string"
    && typeof pass.category === "string"
    && typeof pass.location === "string"
    && typeof pass.dateLabel === "string"
    && typeof pass.venue === "string"
    && typeof pass.section === "string"
    && typeof pass.seller === "string"
    && typeof pass.priceMinor === "number"
    && typeof pass.imageUrl === "string"
    && typeof pass.ownerWallet === "string"
    && (pass.resalePriceMinor === null || typeof pass.resalePriceMinor === "number");
}
