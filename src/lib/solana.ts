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
  buyResaleInstruction,
  cancelListingInstruction,
  decodeEventConfig,
  decodeEventId,
  DEVNET_USDC_MINT,
  eventPda,
  listTicketInstruction,
  PASS_PROGRAM_ID,
  PASS_PROGRAM_DISCRIMINATORS,
  resaleListingPda,
  redeemTicketInstruction,
  ticketPda,
} from "./pass-program";

const DEVNET_RPC_URL = "https://api.devnet.solana.com";
const CORE_PROGRAM_ID = new PublicKey("CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d");
const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const configuredRpc = process.env.SOLANA_RPC_URL;
if (configuredRpc && process.env.SOLANA_CLUSTER !== "devnet") {
  throw new Error("SOLANA_CLUSTER must be devnet when configuring SOLANA_RPC_URL");
}
export const connection = new Connection(configuredRpc || DEVNET_RPC_URL, "confirmed");

function getCoreAssetOwner(assetInfo: Awaited<ReturnType<typeof connection.getAccountInfo>>) {
  if (!assetInfo || !assetInfo.owner.equals(CORE_PROGRAM_ID) || assetInfo.data.length < 33 || assetInfo.data[0] !== 1) {
    return null;
  }
  return new PublicKey(assetInfo.data.subarray(1, 33));
}

function assertTicketRecord(
  ticketInfo: Awaited<ReturnType<typeof connection.getAccountInfo>>,
  programId: PublicKey,
  event: PublicKey,
  asset: PublicKey,
) {
  const discriminator = createHash("sha256").update("account:TicketRecord").digest().subarray(0, 8);
  if (!ticketInfo || !ticketInfo.owner.equals(programId)
    || ticketInfo.data.length < 77
    || !ticketInfo.data.subarray(0, 8).equals(discriminator)
    || !new PublicKey(ticketInfo.data.subarray(8, 40)).equals(event)
    || !new PublicKey(ticketInfo.data.subarray(40, 72)).equals(asset)
    || ticketInfo.data[76] !== 0) {
    throw new Error("On-chain ticket is missing, invalid, or already checked in");
  }
}

function assertEventConfig(
  eventInfo: Awaited<ReturnType<typeof connection.getAccountInfo>>,
  programId: PublicKey,
  organizer: PublicKey,
  eventId: string,
) {
  if (!eventInfo || !eventInfo.owner.equals(programId)) throw new Error("On-chain event configuration was not found");
  const config = decodeEventConfig(eventInfo.data);
  if (!config.organizer.equals(organizer) || config.eventId !== eventId
    || !config.usdcMint.equals(DEVNET_USDC_MINT)) {
    throw new Error("On-chain event configuration does not match this pass");
  }
  return config;
}

function parseResaleListing(data: Buffer) {
  const discriminator = createHash("sha256").update("account:ResaleListing").digest().subarray(0, 8);
  if (data.length < 113 || !data.subarray(0, 8).equals(discriminator)) {
    throw new Error("On-chain resale listing is invalid");
  }
  return {
    event: new PublicKey(data.subarray(8, 40)),
    asset: new PublicKey(data.subarray(40, 72)),
    seller: new PublicKey(data.subarray(72, 104)),
    priceUsdc: data.readBigUInt64LE(104),
    bump: data[112],
  };
}

function getParsedPassInstruction(signature: string, discriminator: Uint8Array) {
  const programId = PASS_PROGRAM_ID;
  if (!programId) return Promise.resolve(null);
  return connection.getParsedTransaction(signature, {
    commitment: "finalized",
    maxSupportedTransactionVersion: 0,
  }).then(parsed => {
    if (!parsed || parsed.meta?.err || !parsed.transaction.signatures.includes(signature)) return null;
    const instruction = parsed.transaction.message.instructions.find(candidate => {
      if (!("accounts" in candidate) || !("data" in candidate) || !candidate.programId.equals(programId)) return false;
      return Buffer.from(bs58.decode(candidate.data).subarray(0, 8)).equals(Buffer.from(discriminator));
    });
    return instruction && "accounts" in instruction ? { parsed, instruction } : null;
  });
}

export async function buildOnchainTicketListing(input: {
  sellerAddress: string;
  assetAddress: string;
  eventId: string;
  organizerAddress: string;
  priceMinor: number;
}) {
  if (!PASS_PROGRAM_ID) throw new Error("PASS_PROGRAM_ID is not configured");
  if (!Number.isSafeInteger(input.priceMinor) || input.priceMinor <= 0) throw new Error("Listing price must be greater than zero");
  const seller = new PublicKey(input.sellerAddress);
  const asset = new PublicKey(input.assetAddress);
  const organizer = new PublicKey(input.organizerAddress);
  const event = eventPda(organizer, decodeEventId(input.eventId));
  const listing = resaleListingPda(asset);
  const ticket = ticketPda(event, asset);
  const [eventInfo, ticketInfo, assetInfo, listingInfo] = await Promise.all([
    connection.getAccountInfo(event, "finalized"),
    connection.getAccountInfo(ticket, "finalized"),
    connection.getAccountInfo(asset, "finalized"),
    connection.getAccountInfo(listing, "finalized"),
  ]);
  assertEventConfig(eventInfo, PASS_PROGRAM_ID, organizer, input.eventId);
  assertTicketRecord(ticketInfo, PASS_PROGRAM_ID, event, asset);
  if (!getCoreAssetOwner(assetInfo)?.equals(seller)) throw new Error("Connected wallet is not the current on-chain ticket owner");
  if (listingInfo) throw new Error("This ticket already has an active on-chain resale listing");

  const transaction = new Transaction().add(listTicketInstruction({
    seller,
    event,
    asset,
    priceUsdc: BigInt(input.priceMinor) * 10_000n,
  }));
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  transaction.feePayer = seller;
  transaction.recentBlockhash = blockhash;
  return { transaction, lastValidBlockHeight, listingAddress: listing.toBase58() };
}

export async function buildOnchainResalePurchase(input: {
  buyerAddress: string;
  sellerAddress: string;
  assetAddress: string;
  eventId: string;
  organizerAddress: string;
  priceMinor: number;
}) {
  if (!PASS_PROGRAM_ID) throw new Error("PASS_PROGRAM_ID is not configured");
  const buyer = new PublicKey(input.buyerAddress);
  const seller = new PublicKey(input.sellerAddress);
  const asset = new PublicKey(input.assetAddress);
  const organizer = new PublicKey(input.organizerAddress);
  if (buyer.equals(seller)) throw new Error("You cannot buy your own ticket listing");
  const event = eventPda(organizer, decodeEventId(input.eventId));
  const listing = resaleListingPda(asset);
  const ticket = ticketPda(event, asset);
  const [eventInfo, ticketInfo, assetInfo, listingInfo] = await Promise.all([
    connection.getAccountInfo(event, "finalized"),
    connection.getAccountInfo(ticket, "finalized"),
    connection.getAccountInfo(asset, "finalized"),
    connection.getAccountInfo(listing, "finalized"),
  ]);
  const config = assertEventConfig(eventInfo, PASS_PROGRAM_ID, organizer, input.eventId);
  assertTicketRecord(ticketInfo, PASS_PROGRAM_ID, event, asset);
  const chainListing = listingInfo && listingInfo.owner.equals(PASS_PROGRAM_ID)
    ? parseResaleListing(listingInfo.data)
    : null;
  if (!chainListing || !chainListing.event.equals(event) || !chainListing.asset.equals(asset)
    || !chainListing.seller.equals(seller) || chainListing.priceUsdc !== BigInt(input.priceMinor) * 10_000n
    || !getCoreAssetOwner(assetInfo)?.equals(listing)) {
    throw new Error("This on-chain resale listing is no longer available");
  }

  const buyerTokenAccount = await getAssociatedTokenAddress(DEVNET_USDC_MINT, buyer);
  const sellerTokenAccount = await getAssociatedTokenAddress(DEVNET_USDC_MINT, seller);
  const transaction = new Transaction();
  if (!(await connection.getAccountInfo(buyerTokenAccount))) {
    transaction.add(createAssociatedTokenAccountInstruction(buyer, buyerTokenAccount, buyer, DEVNET_USDC_MINT));
  }
  if (!(await connection.getAccountInfo(sellerTokenAccount))) {
    transaction.add(createAssociatedTokenAccountInstruction(buyer, sellerTokenAccount, seller, DEVNET_USDC_MINT));
  }
  transaction.add(buyResaleInstruction({
    buyer,
    seller,
    event,
    asset,
    buyerTokenAccount,
    sellerTokenAccount,
  }));
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  transaction.feePayer = buyer;
  transaction.recentBlockhash = blockhash;
  return { transaction, lastValidBlockHeight, listingAddress: listing.toBase58(), eventAddress: event.toBase58(), mint: config.usdcMint.toBase58() };
}

export async function buildOnchainListingCancellation(input: {
  sellerAddress: string;
  assetAddress: string;
  eventId: string;
  organizerAddress: string;
  priceMinor: number;
}) {
  if (!PASS_PROGRAM_ID) throw new Error("PASS_PROGRAM_ID is not configured");
  const seller = new PublicKey(input.sellerAddress);
  const asset = new PublicKey(input.assetAddress);
  const organizer = new PublicKey(input.organizerAddress);
  const event = eventPda(organizer, decodeEventId(input.eventId));
  const listing = resaleListingPda(asset);
  const [eventInfo, ticketInfo, assetInfo, listingInfo] = await Promise.all([
    connection.getAccountInfo(event, "finalized"),
    connection.getAccountInfo(ticketPda(event, asset), "finalized"),
    connection.getAccountInfo(asset, "finalized"),
    connection.getAccountInfo(listing, "finalized"),
  ]);
  assertEventConfig(eventInfo, PASS_PROGRAM_ID, organizer, input.eventId);
  assertTicketRecord(ticketInfo, PASS_PROGRAM_ID, event, asset);
  const chainListing = listingInfo && listingInfo.owner.equals(PASS_PROGRAM_ID)
    ? parseResaleListing(listingInfo.data)
    : null;
  if (!chainListing || !chainListing.event.equals(event) || !chainListing.asset.equals(asset)
    || !chainListing.seller.equals(seller) || chainListing.priceUsdc !== BigInt(input.priceMinor) * 10_000n
    || !getCoreAssetOwner(assetInfo)?.equals(listing)) {
    throw new Error("This on-chain resale listing is no longer active");
  }
  const transaction = new Transaction().add(cancelListingInstruction({ seller, event, asset }));
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  transaction.feePayer = seller;
  transaction.recentBlockhash = blockhash;
  return { transaction, lastValidBlockHeight };
}

export async function verifyOnchainTicketListing(input: {
  signature: string;
  sellerAddress: string;
  assetAddress: string;
  eventId: string;
  organizerAddress: string;
  priceMinor: number;
}) {
  if (!PASS_PROGRAM_ID) return false;
  const seller = new PublicKey(input.sellerAddress);
  const asset = new PublicKey(input.assetAddress);
  const event = eventPda(new PublicKey(input.organizerAddress), decodeEventId(input.eventId));
  const listing = resaleListingPda(asset);
  const result = await getParsedPassInstruction(input.signature, PASS_PROGRAM_DISCRIMINATORS.listTicket);
  if (!result || result.instruction.accounts.length !== 7
    || !result.instruction.accounts[0].equals(seller)
    || !result.instruction.accounts[1].equals(event)
    || !result.instruction.accounts[2].equals(ticketPda(event, asset))
    || !result.instruction.accounts[3].equals(listing)
    || !result.instruction.accounts[4].equals(asset)
    || !result.parsed.transaction.message.accountKeys.some(key => key.pubkey.equals(seller) && key.signer)
    || BigInt(Buffer.from(bs58.decode(result.instruction.data).subarray(8)).readBigUInt64LE(0)) !== BigInt(input.priceMinor) * 10_000n) return false;
  const [listingInfo, assetInfo] = await Promise.all([
    connection.getAccountInfo(listing, "finalized"),
    connection.getAccountInfo(asset, "finalized"),
  ]);
  if (!listingInfo?.owner.equals(PASS_PROGRAM_ID) || !getCoreAssetOwner(assetInfo)?.equals(listing)) return false;
  const chainListing = parseResaleListing(listingInfo.data);
  return chainListing.event.equals(event) && chainListing.asset.equals(asset)
    && chainListing.seller.equals(seller) && chainListing.priceUsdc === BigInt(input.priceMinor) * 10_000n;
}

export async function verifyOnchainListingCancellation(input: {
  signature: string;
  sellerAddress: string;
  assetAddress: string;
  eventId: string;
  organizerAddress: string;
}) {
  if (!PASS_PROGRAM_ID) return false;
  const seller = new PublicKey(input.sellerAddress);
  const asset = new PublicKey(input.assetAddress);
  const event = eventPda(new PublicKey(input.organizerAddress), decodeEventId(input.eventId));
  const listing = resaleListingPda(asset);
  const result = await getParsedPassInstruction(input.signature, PASS_PROGRAM_DISCRIMINATORS.cancelListing);
  if (!result || result.instruction.accounts.length !== 7
    || !result.instruction.accounts[0].equals(seller)
    || !result.instruction.accounts[1].equals(event)
    || !result.instruction.accounts[2].equals(ticketPda(event, asset))
    || !result.instruction.accounts[3].equals(listing)
    || !result.instruction.accounts[4].equals(asset)
    || !result.parsed.transaction.message.accountKeys.some(key => key.pubkey.equals(seller) && key.signer)) return false;
  const [listingInfo, assetInfo] = await Promise.all([
    connection.getAccountInfo(listing, "finalized"),
    connection.getAccountInfo(asset, "finalized"),
  ]);
  return !listingInfo && getCoreAssetOwner(assetInfo)?.equals(seller) === true;
}

export async function verifyOnchainResalePurchase(input: {
  signature: string;
  buyerAddress: string;
  sellerAddress: string;
  assetAddress: string;
  eventId: string;
  organizerAddress: string;
}) {
  if (!PASS_PROGRAM_ID) return false;
  const buyer = new PublicKey(input.buyerAddress);
  const seller = new PublicKey(input.sellerAddress);
  const asset = new PublicKey(input.assetAddress);
  const event = eventPda(new PublicKey(input.organizerAddress), decodeEventId(input.eventId));
  const listing = resaleListingPda(asset);
  const result = await getParsedPassInstruction(input.signature, PASS_PROGRAM_DISCRIMINATORS.buyResale);
  if (!result || result.instruction.accounts.length !== 12
    || !result.instruction.accounts[0].equals(buyer)
    || !result.instruction.accounts[1].equals(seller)
    || !result.instruction.accounts[2].equals(event)
    || !result.instruction.accounts[3].equals(ticketPda(event, asset))
    || !result.instruction.accounts[4].equals(listing)
    || !result.instruction.accounts[5].equals(asset)
    || !result.instruction.accounts[6].equals(await getAssociatedTokenAddress(DEVNET_USDC_MINT, buyer))
    || !result.instruction.accounts[7].equals(await getAssociatedTokenAddress(DEVNET_USDC_MINT, seller))
    || !result.instruction.accounts[8].equals(DEVNET_USDC_MINT)
    || !result.instruction.accounts[9].equals(TOKEN_PROGRAM_ID)
    || !result.parsed.transaction.message.accountKeys.some(key => key.pubkey.equals(buyer) && key.signer)) return false;
  const [listingInfo, assetInfo] = await Promise.all([
    connection.getAccountInfo(listing, "finalized"),
    connection.getAccountInfo(asset, "finalized"),
  ]);
  return !listingInfo && getCoreAssetOwner(assetInfo)?.equals(buyer) === true;
}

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
