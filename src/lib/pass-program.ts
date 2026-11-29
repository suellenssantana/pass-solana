import {
  PublicKey,
  SystemProgram,
  TransactionInstruction,
} from "@solana/web3.js";
import { Buffer } from "buffer";

export const DEVNET_USDC_MINT = new PublicKey("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");
const configuredProgramId = process.env.NEXT_PUBLIC_PASS_PROGRAM_ID || process.env.PASS_PROGRAM_ID;
export const PASS_PROGRAM_ID = configuredProgramId
  ? new PublicKey(configuredProgramId)
  : null;

const CREATE_EVENT_DISCRIMINATOR = Uint8Array.from([49, 219, 29, 203, 22, 98, 100, 87]);
const BUY_TICKET_DISCRIMINATOR = Uint8Array.from([11, 24, 17, 193, 168, 116, 164, 169]);
const REDEEM_TICKET_DISCRIMINATOR = Uint8Array.from([129, 120, 104, 224, 155, 25, 22, 192]);
const LIST_TICKET_DISCRIMINATOR = Uint8Array.from([11, 213, 240, 45, 246, 35, 44, 162]);
const BUY_RESALE_DISCRIMINATOR = Uint8Array.from([71, 230, 159, 123, 90, 231, 111, 104]);
const CANCEL_LISTING_DISCRIMINATOR = Uint8Array.from([41, 183, 50, 232, 230, 233, 157, 70]);
const EVENT_ACCOUNT_DISCRIMINATOR = Uint8Array.from([85, 63, 74, 243, 198, 192, 138, 0]);
const EVENT_SEED = new TextEncoder().encode("event");
const TICKET_SEED = new TextEncoder().encode("ticket");
const LISTING_SEED = new TextEncoder().encode("resale");
const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const CORE_PROGRAM_ID = new PublicKey("CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d");

function concatBytes(...values: Uint8Array[]) {
  const result = new Uint8Array(values.reduce((length, value) => length + value.length, 0));
  let offset = 0;
  for (const value of values) {
    result.set(value, offset);
    offset += value.length;
  }
  return result;
}

function encodeString(value: string) {
  const bytes = new TextEncoder().encode(value);
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, bytes.length, true);
  return concatBytes(length, bytes);
}

function encodeU32(value: number) {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, true);
  return bytes;
}

function encodeU64(value: bigint) {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setBigUint64(0, value, true);
  return bytes;
}

export function decodeEventId(value: string) {
  if (!/^[0-9a-f]{64}$/i.test(value)) throw new Error("Invalid on-chain event ID");
  return Uint8Array.from(value.match(/.{2}/g)!, byte => Number.parseInt(byte, 16));
}

export function eventPda(organizer: PublicKey, eventId: Uint8Array) {
  if (!PASS_PROGRAM_ID) throw new Error("PASS_PROGRAM_ID is not configured");
  return PublicKey.findProgramAddressSync(
    [EVENT_SEED, organizer.toBytes(), eventId],
    PASS_PROGRAM_ID,
  )[0];
}

export function ticketPda(event: PublicKey, asset: PublicKey) {
  if (!PASS_PROGRAM_ID) throw new Error("PASS_PROGRAM_ID is not configured");
  return PublicKey.findProgramAddressSync(
    [TICKET_SEED, event.toBytes(), asset.toBytes()],
    PASS_PROGRAM_ID,
  )[0];
}

export function resaleListingPda(asset: PublicKey) {
  if (!PASS_PROGRAM_ID) throw new Error("PASS_PROGRAM_ID is not configured");
  return PublicKey.findProgramAddressSync(
    [LISTING_SEED, asset.toBytes()],
    PASS_PROGRAM_ID,
  )[0];
}

export function listTicketInstruction(input: {
  seller: PublicKey;
  event: PublicKey;
  asset: PublicKey;
  priceUsdc: bigint;
}) {
  if (!PASS_PROGRAM_ID) throw new Error("PASS_PROGRAM_ID is not configured");
  const listing = resaleListingPda(input.asset);
  return new TransactionInstruction({
    programId: PASS_PROGRAM_ID,
    keys: [
      { pubkey: input.seller, isSigner: true, isWritable: true },
      { pubkey: input.event, isSigner: false, isWritable: false },
      { pubkey: ticketPda(input.event, input.asset), isSigner: false, isWritable: false },
      { pubkey: listing, isSigner: false, isWritable: true },
      { pubkey: input.asset, isSigner: false, isWritable: true },
      { pubkey: CORE_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(concatBytes(LIST_TICKET_DISCRIMINATOR, encodeU64(input.priceUsdc))),
  });
}

export function buyResaleInstruction(input: {
  buyer: PublicKey;
  seller: PublicKey;
  event: PublicKey;
  asset: PublicKey;
  buyerTokenAccount: PublicKey;
  sellerTokenAccount: PublicKey;
}) {
  if (!PASS_PROGRAM_ID) throw new Error("PASS_PROGRAM_ID is not configured");
  const listing = resaleListingPda(input.asset);
  return new TransactionInstruction({
    programId: PASS_PROGRAM_ID,
    keys: [
      { pubkey: input.buyer, isSigner: true, isWritable: true },
      { pubkey: input.seller, isSigner: false, isWritable: true },
      { pubkey: input.event, isSigner: false, isWritable: false },
      { pubkey: ticketPda(input.event, input.asset), isSigner: false, isWritable: false },
      { pubkey: listing, isSigner: false, isWritable: true },
      { pubkey: input.asset, isSigner: false, isWritable: true },
      { pubkey: input.buyerTokenAccount, isSigner: false, isWritable: true },
      { pubkey: input.sellerTokenAccount, isSigner: false, isWritable: true },
      { pubkey: DEVNET_USDC_MINT, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: CORE_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(BUY_RESALE_DISCRIMINATOR),
  });
}

export function cancelListingInstruction(input: {
  seller: PublicKey;
  event: PublicKey;
  asset: PublicKey;
}) {
  if (!PASS_PROGRAM_ID) throw new Error("PASS_PROGRAM_ID is not configured");
  const listing = resaleListingPda(input.asset);
  return new TransactionInstruction({
    programId: PASS_PROGRAM_ID,
    keys: [
      { pubkey: input.seller, isSigner: true, isWritable: true },
      { pubkey: input.event, isSigner: false, isWritable: false },
      { pubkey: ticketPda(input.event, input.asset), isSigner: false, isWritable: false },
      { pubkey: listing, isSigner: false, isWritable: true },
      { pubkey: input.asset, isSigner: false, isWritable: true },
      { pubkey: CORE_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(CANCEL_LISTING_DISCRIMINATOR),
  });
}

export function createEventInstruction(input: {
  organizer: PublicKey;
  eventId: Uint8Array;
  title: string;
  metadataUri: string;
  capacity: number;
  priceUsdc: bigint;
  treasury: PublicKey;
}) {
  if (!PASS_PROGRAM_ID) throw new Error("PASS_PROGRAM_ID is not configured");
  const [event] = PublicKey.findProgramAddressSync(
    [EVENT_SEED, input.organizer.toBytes(), input.eventId],
    PASS_PROGRAM_ID,
  );
  const data = concatBytes(
    CREATE_EVENT_DISCRIMINATOR,
    input.eventId,
    encodeString(input.title),
    encodeString(input.metadataUri),
    encodeU32(input.capacity),
    encodeU64(input.priceUsdc),
    input.treasury.toBytes(),
  );
  return new TransactionInstruction({
    programId: PASS_PROGRAM_ID,
    keys: [
      { pubkey: input.organizer, isSigner: true, isWritable: true },
      { pubkey: event, isSigner: false, isWritable: true },
      { pubkey: DEVNET_USDC_MINT, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(data),
  });
}

export function buyTicketInstruction(input: {
  buyer: PublicKey;
  event: PublicKey;
  asset: PublicKey;
  buyerTokenAccount: PublicKey;
  treasuryTokenAccount: PublicKey;
}) {
  if (!PASS_PROGRAM_ID) throw new Error("PASS_PROGRAM_ID is not configured");
  const ticket = ticketPda(input.event, input.asset);
  return new TransactionInstruction({
    programId: PASS_PROGRAM_ID,
    keys: [
      { pubkey: input.buyer, isSigner: true, isWritable: true },
      { pubkey: input.event, isSigner: false, isWritable: true },
      { pubkey: ticket, isSigner: false, isWritable: true },
      { pubkey: input.asset, isSigner: true, isWritable: true },
      { pubkey: input.buyerTokenAccount, isSigner: false, isWritable: true },
      { pubkey: input.treasuryTokenAccount, isSigner: false, isWritable: true },
      { pubkey: DEVNET_USDC_MINT, isSigner: false, isWritable: false },
      { pubkey: new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"), isSigner: false, isWritable: false },
      { pubkey: new PublicKey("CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d"), isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(BUY_TICKET_DISCRIMINATOR),
  });
}

export function redeemTicketInstruction(input: {
  organizer: PublicKey;
  event: PublicKey;
  asset: PublicKey;
}) {
  if (!PASS_PROGRAM_ID) throw new Error("PASS_PROGRAM_ID is not configured");
  return new TransactionInstruction({
    programId: PASS_PROGRAM_ID,
    keys: [
      { pubkey: input.event, isSigner: false, isWritable: false },
      { pubkey: input.organizer, isSigner: true, isWritable: false },
      { pubkey: ticketPda(input.event, input.asset), isSigner: false, isWritable: true },
      { pubkey: input.asset, isSigner: false, isWritable: true },
      { pubkey: new PublicKey("CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d"), isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(REDEEM_TICKET_DISCRIMINATOR),
  });
}

export function decodeEventConfig(data: Buffer) {
  if (!data.subarray(0, 8).equals(Buffer.from(EVENT_ACCOUNT_DISCRIMINATOR))) {
    throw new Error("On-chain event account has an invalid discriminator");
  }
  let offset = 8;
  const read = (size: number) => {
    const value = data.subarray(offset, offset + size);
    if (value.length !== size) throw new Error("On-chain event account is truncated");
    offset += size;
    return value;
  };
  const readString = () => {
    const size = read(4).readUInt32LE(0);
    return read(size).toString("utf8");
  };
  const organizer = new PublicKey(read(32));
  const eventId = read(32).toString("hex");
  const treasury = new PublicKey(read(32));
  const usdcMint = new PublicKey(read(32));
  const capacity = read(4).readUInt32LE(0);
  const minted = read(4).readUInt32LE(0);
  const priceUsdc = read(8).readBigUInt64LE(0);
  read(1);
  const title = readString();
  const metadataUri = readString();
  return { organizer, eventId, treasury, usdcMint, capacity, minted, priceUsdc, title, metadataUri };
}

export const PASS_PROGRAM_DISCRIMINATORS = {
  buyResale: BUY_RESALE_DISCRIMINATOR,
  buyTicket: BUY_TICKET_DISCRIMINATOR,
  cancelListing: CANCEL_LISTING_DISCRIMINATOR,
  createEvent: CREATE_EVENT_DISCRIMINATOR,
  listTicket: LIST_TICKET_DISCRIMINATOR,
  redeemTicket: REDEEM_TICKET_DISCRIMINATOR,
};
