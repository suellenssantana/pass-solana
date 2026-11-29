import { createHash } from "node:crypto";
import {
  createAssociatedTokenAccountInstruction,
  getAssociatedTokenAddress,
} from "@solana/spl-token";
import {
  Connection,
  PublicKey,
  Transaction,
} from "@solana/web3.js";
import bs58 from "bs58";
import {
  buyTicketInstruction,
  decodeEventConfig,
  decodeEventId,
  DEVNET_USDC_MINT,
  eventPda,
  PASS_PROGRAM_ID,
  PASS_PROGRAM_DISCRIMINATORS,
  redeemTicketInstruction,
  ticketPda,
} from "./pass-program";

const DEVNET_RPC_URL = "https://api.devnet.solana.com";
const configuredRpc = process.env.SOLANA_RPC_URL;
if (configuredRpc && process.env.SOLANA_CLUSTER !== "devnet") {
  throw new Error("SOLANA_CLUSTER must be devnet when configuring SOLANA_RPC_URL");
}
export const connection = new Connection(configuredRpc || DEVNET_RPC_URL, "confirmed");

export async function buildOnchainTicketPurchase(input: {
  buyerAddress: string;
  assetAddress: string;
  eventId: string;
  organizerAddress: string;
  expectedPriceUsdc: bigint;
}) {
  if (!PASS_PROGRAM_ID) throw new Error("PASS_PROGRAM_ID is not configured");
  const buyer = new PublicKey(input.buyerAddress);
  const asset = new PublicKey(input.assetAddress);
  const organizer = new PublicKey(input.organizerAddress);
  const event = eventPda(organizer, decodeEventId(input.eventId));
  const eventAccount = await connection.getAccountInfo(event, "finalized");
  if (!eventAccount || !eventAccount.owner.equals(PASS_PROGRAM_ID)) throw new Error("On-chain event configuration was not found");
  const eventConfig = decodeEventConfig(eventAccount.data);
  if (!eventConfig.organizer.equals(organizer)
    || eventConfig.eventId !== input.eventId
    || !eventConfig.usdcMint.equals(DEVNET_USDC_MINT)
    || eventConfig.priceUsdc !== input.expectedPriceUsdc) {
    throw new Error("On-chain event price or configuration does not match this order");
  }
  const treasury = eventConfig.treasury;
  const buyerTokenAccount = await getAssociatedTokenAddress(
    DEVNET_USDC_MINT,
    buyer,
  );
  const treasuryTokenAccount = await getAssociatedTokenAddress(
    DEVNET_USDC_MINT,
    treasury,
  );
  const transaction = new Transaction();

  if (!(await connection.getAccountInfo(buyerTokenAccount))) {
    transaction.add(createAssociatedTokenAccountInstruction(
      buyer,
      buyerTokenAccount,
      buyer,
      DEVNET_USDC_MINT,
    ));
  }
  if (!(await connection.getAccountInfo(treasuryTokenAccount))) {
    transaction.add(createAssociatedTokenAccountInstruction(
      buyer,
      treasuryTokenAccount,
      treasury,
      DEVNET_USDC_MINT,
    ));
  }
  transaction.add(buyTicketInstruction({
    buyer,
    event,
    asset,
    buyerTokenAccount,
    treasuryTokenAccount,
  }));
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  transaction.feePayer = buyer;
  transaction.recentBlockhash = blockhash;
  return { transaction, lastValidBlockHeight, eventAddress: event.toBase58() };
}

export async function verifyOnchainTicketPurchase(input: {
  signature: string;
  buyerAddress: string;
  assetAddress: string;
  organizerAddress: string;
  eventId: string;
  expectedPriceUsdc: bigint;
}) {
  const configuredProgramId = process.env.PASS_PROGRAM_ID || process.env.NEXT_PUBLIC_PASS_PROGRAM_ID;
  if (!configuredProgramId) return false;
  const programId = new PublicKey(configuredProgramId);
  const buyer = new PublicKey(input.buyerAddress);
  const asset = new PublicKey(input.assetAddress);
  const event = eventPda(new PublicKey(input.organizerAddress), decodeEventId(input.eventId));
  const ticket = ticketPda(event, asset);
  const eventAccount = await connection.getAccountInfo(event, "finalized");
  if (!eventAccount || !eventAccount.owner.equals(programId)) return false;
  const eventConfig = decodeEventConfig(eventAccount.data);
  if (!eventConfig.organizer.equals(new PublicKey(input.organizerAddress))
    || eventConfig.eventId !== input.eventId
    || !eventConfig.usdcMint.equals(DEVNET_USDC_MINT)
    || eventConfig.priceUsdc !== input.expectedPriceUsdc) return false;
  const buyerTokenAccount = await getAssociatedTokenAddress(DEVNET_USDC_MINT, buyer);
  const treasuryTokenAccount = await getAssociatedTokenAddress(DEVNET_USDC_MINT, eventConfig.treasury);
  const parsed = await connection.getParsedTransaction(input.signature, {
    commitment: "finalized",
    maxSupportedTransactionVersion: 0,
  });
  if (!parsed || parsed.meta?.err || !parsed.transaction.signatures.includes(input.signature)) return false;
  if (!parsed.transaction.message.accountKeys.some(key => key.pubkey.equals(buyer) && key.signer)) return false;

  const purchaseInstruction = parsed.transaction.message.instructions.find(instruction => {
    if (!("accounts" in instruction) || !("data" in instruction)) return false;
    if (!instruction.programId.equals(programId)) return false;
    const data = bs58.decode(instruction.data);
    return Buffer.from(data.subarray(0, 8)).equals(Buffer.from(PASS_PROGRAM_DISCRIMINATORS.buyTicket));
  });
  if (!purchaseInstruction || !("accounts" in purchaseInstruction)) return false;
  const accounts = purchaseInstruction.accounts;
  if (accounts.length !== 10
    || !accounts[0].equals(buyer)
    || !accounts[1].equals(event)
    || !accounts[2].equals(ticket)
    || !accounts[3].equals(asset)
    || !accounts[4].equals(buyerTokenAccount)
    || !accounts[5].equals(treasuryTokenAccount)
    || !accounts[6].equals(DEVNET_USDC_MINT)) return false;

  const [ticketAccount, assetAccount] = await Promise.all([
    connection.getAccountInfo(ticket, "finalized"),
    connection.getAccountInfo(asset, "finalized"),
  ]);
  if (!ticketAccount || !ticketAccount.owner.equals(programId)
    || !assetAccount
    || !assetAccount.owner.equals(new PublicKey("CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d"))) return false;

  const ticketDiscriminator = createHash("sha256").update("account:TicketRecord").digest().subarray(0, 8);
  if (!ticketAccount.data.subarray(0, 8).equals(ticketDiscriminator)
    || !new PublicKey(ticketAccount.data.subarray(8, 40)).equals(event)
    || !new PublicKey(ticketAccount.data.subarray(40, 72)).equals(asset)) return false;
  return true;
}

export async function buildOnchainTicketRedemption(input: {
  organizerAddress: string;
  assetAddress: string;
  eventId: string;
}) {
  const organizer = new PublicKey(input.organizerAddress);
  const asset = new PublicKey(input.assetAddress);
  const event = eventPda(organizer, decodeEventId(input.eventId));
  const transaction = new Transaction().add(redeemTicketInstruction({ organizer, event, asset }));
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  transaction.feePayer = organizer;
  transaction.recentBlockhash = blockhash;
  return { transaction, lastValidBlockHeight };
}

export async function verifyOnchainTicketRedemption(input: {
  signature: string;
  organizerAddress: string;
  assetAddress: string;
  eventId: string;
}) {
  const configuredProgramId = process.env.PASS_PROGRAM_ID || process.env.NEXT_PUBLIC_PASS_PROGRAM_ID;
  if (!configuredProgramId) return false;
  const programId = new PublicKey(configuredProgramId);
  const organizer = new PublicKey(input.organizerAddress);
  const asset = new PublicKey(input.assetAddress);
  const event = eventPda(organizer, decodeEventId(input.eventId));
  const ticket = ticketPda(event, asset);
  const parsed = await connection.getParsedTransaction(input.signature, {
    commitment: "finalized",
    maxSupportedTransactionVersion: 0,
  });
  if (!parsed || parsed.meta?.err || !parsed.transaction.signatures.includes(input.signature)) return false;

  const redemptionInstruction = parsed.transaction.message.instructions.find(instruction => {
    if (!("accounts" in instruction) || !("data" in instruction)) return false;
    if (!instruction.programId.equals(programId)) return false;
    const data = bs58.decode(instruction.data);
    return Buffer.from(data.subarray(0, 8)).equals(Buffer.from(PASS_PROGRAM_DISCRIMINATORS.redeemTicket));
  });
  if (!redemptionInstruction || !("accounts" in redemptionInstruction)) return false;
  const accounts = redemptionInstruction.accounts;
  if (accounts.length !== 6
    || !accounts[0].equals(event)
    || !accounts[1].equals(organizer)
    || !accounts[2].equals(ticket)
    || !accounts[3].equals(asset)
    || !parsed.transaction.message.accountKeys.some(key => key.pubkey.equals(organizer) && key.signer)) return false;

  const ticketAccount = await connection.getAccountInfo(ticket, "finalized");
  if (!ticketAccount || !ticketAccount.owner.equals(programId)
    || !ticketAccount.data.subarray(8, 40).equals(event.toBuffer())
    || !ticketAccount.data.subarray(40, 72).equals(asset.toBuffer())
    || ticketAccount.data[76] !== 1) return false;
  return true;
}
