export type DemoListing = {
  id: string;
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

const storageKey = "pass-demo-wallet-v1";

export function readDemoPasses(): DemoPass[] {
  const stored = window.localStorage.getItem(storageKey);
  if (!stored) return [];

  const parsed: unknown = JSON.parse(stored);
  if (!Array.isArray(parsed) || !parsed.every(isDemoPass)) {
    throw new Error("Demo wallet data is invalid. Clear this browser's demo wallet and try again.");
  }
  return parsed;
}

export function createDemoPass(listing: DemoListing): DemoPass {
  const pass: DemoPass = {
    ...listing,
    passId: window.crypto.randomUUID(),
    purchasedAt: new Date().toISOString(),
  };
  const passes = readDemoPasses();
  window.localStorage.setItem(storageKey, JSON.stringify([pass, ...passes]));
  return pass;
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
    && typeof pass.imageUrl === "string";
}
