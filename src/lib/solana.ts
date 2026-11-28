import { Connection, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAssociatedTokenAddress } from "@solana/spl-token";
export const connection = new Connection(process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com", "confirmed");
export async function buildUsdcTransfer(walletAddress: string, treasuryAddress: string, mintAddress: string, amountMinor: number, orderReference: string, decimals = 6) {
  const owner = new PublicKey(walletAddress), treasury = new PublicKey(treasuryAddress), mint = new PublicKey(mintAddress);
  const source = await getAssociatedTokenAddress(mint, owner);
  const destination = await getAssociatedTokenAddress(mint, treasury);
  const transaction = new Transaction();
  transaction.add(createAssociatedTokenAccountIdempotentInstruction(owner, destination, treasury, mint));
  transaction.add(createTransferCheckedInstruction(source, mint, destination, owner, BigInt(amountMinor), decimals));
  transaction.add(new TransactionInstruction({ programId: new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"), keys: [], data: Buffer.from(`PASS_ORDER:${orderReference}`) }));
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  transaction.feePayer = owner;
  transaction.recentBlockhash = blockhash;
  return { transaction, lastValidBlockHeight };
}
export async function verifyUsdcPayment(signature: string, wallet: string, treasury: string, mint: string, expectedMinor: number, orderReference: string) {
  const tx = await connection.getParsedTransaction(signature, { commitment: "finalized", maxSupportedTransactionVersion: 0 });
  if (!tx || tx.meta?.err) return false;
  const owner = new PublicKey(wallet).toBase58(), treasuryKey = new PublicKey(treasury).toBase58(), mintKey = new PublicKey(mint).toBase58();
  const instructions = tx.transaction.message.instructions as any[];
  const transfers = instructions.filter(ix => ix.program === "spl-token" && ix.parsed?.type === "transferChecked");
  const hasOrderMemo = instructions.some(ix => ix.program === "spl-memo" && ix.parsed === `PASS_ORDER:${orderReference}`);
  return hasOrderMemo && transfers.some(ix => ix.parsed.info.authority === owner && ix.parsed.info.mint === mintKey && ix.parsed.info.tokenAmount?.amount === String(expectedMinor) && tx.meta?.postTokenBalances?.some(b => b.owner === treasuryKey && b.mint === mintKey));
}
