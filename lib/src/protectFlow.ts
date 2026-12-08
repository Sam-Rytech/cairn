// Wallet-signed Protect flow. The server builds UNSIGNED transactions for a
// member's wallet; it never holds member keys. Every proposal can be decoded
// into plain words so members see what they sign.
import * as multisig from "@sqds/multisig";
import { Connection, PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import { phoenix, toWeb3Ix } from "./phoenix";
import { LOT_SIZE_SOL, formatSol } from "./hedge";
import { buildDelegateTraderIx, buildMarketOrderIx, buildNativeSolDepositIxs, buildUsdcDepositIxs, solToLamports } from "./phoenixIxs";
import { getVaultUsdc } from "./treasury";
import { buildApproveIx, buildExecuteIx, buildProposeIxs, executeComputeLimitIx, getProposalPda, nextTransactionIndex } from "./proposals";
import { fetchMultisig, getVaultPda } from "./squads";
import { readHedgeState } from "./state";
import { buildVaultWithdrawNativeSolIx, readTraderAccount } from "./withdrawAttempt";

const PHOENIX_PROGRAM = "EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih";
const ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
// Ember converts USDC into Phoenix's canonical deposit token (Rise buildDepositFlow).
const EMBER_PROGRAM = "EMBERpYNE6ehWmXymZZS2skiFmCa9V5dp14e1iduM5qy";
const EMBER_DEPOSIT = "242,35,198,137,82,225,242,182";
// From @ellipsis-labs/rise generated/programMetadata.ts (not exported by the SDK).
const PHOENIX_IXS: Record<string, string> = {
  "174,248,63,35,225,236,19,204": "ReallocTrader",
  "155,219,36,36,239,128,21,65": "SyncNative",
  "3,164,192,106,119,91,122,224": "DelegateTrader",
  "201,104,187,105,80,204,84,138": "WithdrawNativeSol",
  "202,39,52,211,53,20,250,88": "DepositFunds",
  "241,36,29,111,208,31,104,217": "WithdrawFunds",
  "90,118,192,252,192,99,39,145": "PlaceMarketOrder",
};

export const short = (a: string | PublicKey) => { const s = a.toString(); return `${s.slice(0, 4)}…${s.slice(-4)}`; };
const sol = (lamports: bigint | number) => `${(Number(lamports) / 1e9).toLocaleString("en-US", { maximumFractionDigits: 4 })} SOL`;

export class FlowError extends Error {}

/** Plain-words description of instructions the vault would sign. */
export const describeInstructions = (
  ixs: { programId: PublicKey; keys: { pubkey: PublicKey }[]; data: Uint8Array }[],
  ctx: { vault: PublicKey; keeper?: PublicKey },
): { text: string; risky: boolean }[] =>
  ixs.flatMap((ix): { text: string; risky: boolean }[] => {
    const pid = ix.programId.toBase58();
    if (ix.programId.equals(SystemProgram.programId) && ix.data[0] === 2 && ix.data.length >= 12) {
      const lamports = Buffer.from(ix.data).readBigUInt64LE(4);
      const to = ix.keys[1]?.pubkey;
      return [{ text: `Send ${sol(lamports)} from the vault to ${to ? short(to) : "?"} (the vault's Phoenix account).`, risky: false }];
    }
    if (pid === PHOENIX_PROGRAM) {
      const name = PHOENIX_IXS[Array.from(ix.data.slice(0, 8)).join(",")];
      switch (name) {
        case "ReallocTrader": return [{ text: "Make room in the vault's Phoenix account for SOL collateral (the vault pays a small rent deposit).", risky: false }];
        case "SyncNative": return [{ text: "Count the SOL just sent as collateral in Phoenix.", risky: false }];
        case "DelegateTrader": {
          // Accounts: 3 trader wallet (signer), 4 trader account, 5 new position authority.
          const to = ix.keys[5]?.pubkey;
          if (to?.equals(ctx.vault)) return [{ text: "Take trading rights back from the keeper. From now on only the vault, through your multisig, can trade on its Phoenix account.", risky: false }];
          if (to && ctx.keeper && to.equals(ctx.keeper)) return [{ text: `Let the Cairn keeper ${short(ctx.keeper)} place and cancel orders on the vault's Phoenix account. It can't withdraw.`, risky: false }];
          return [{ text: `Hand trading rights on the vault's Phoenix account to ${to ? short(to) : "an unknown key"}, which is NOT the Cairn keeper. Check who it is before approving.`, risky: true }];
        }
        case "PlaceMarketOrder": {
          // Accounts: 3 = signer (position authority). Data: [8] packet tag, [9] side (0 buy, 1 sell), [11..19] base lots.
          const signer = ix.keys[3]?.pubkey;
          const buy = ix.data[9] === 0;
          const lots = ix.data.length >= 19 ? Number(Buffer.from(ix.data).readBigUInt64LE(11)) : NaN;
          const size = Number.isFinite(lots) ? `${(lots * LOT_SIZE_SOL).toLocaleString("en-US", { maximumFractionDigits: 2 })} SOL` : "SOL";
          if (signer?.equals(ctx.vault) && buy) return [{ text: `Buy back ${size} of SOL perp at market, closing the short. The fill price is whatever the market gives at that moment.`, risky: false }];
          return [{ text: `${buy ? "Buy" : "Sell"} ${size} of SOL perp at market${signer?.equals(ctx.vault) ? " from the vault" : ""}. Cairn's own proposals never do this; check it before approving.`, risky: true }];
        }
        case "WithdrawNativeSol": {
          // Accounts: 3 = trader (vault, signer), 6 = destination. Data: [8] action tag, [9..17] lamports.
          const dest = ix.keys[6]?.pubkey;
          const lamports = ix.data.length >= 17 ? Buffer.from(ix.data).readBigUInt64LE(9) : null;
          const amt = lamports != null ? sol(lamports) : "SOL";
          return dest?.equals(ctx.vault)
            ? [{ text: `Withdraw ${amt} from the vault's Phoenix account back into the vault.`, risky: false }]
            : [{ text: `Withdraw ${amt} from Phoenix to ${dest ? short(dest) : "an unknown wallet"}, which is NOT the vault. Check who it is before approving.`, risky: true }];
        }
        case "DepositFunds": {
          // Accounts: 3 = trader wallet (signer). Data: [8..16] amount, 6 decimals.
          const fromVault = !!ix.keys[3]?.pubkey.equals(ctx.vault);
          return [{ text: `Deposit ${usdc(ix.data)} into the vault's Phoenix account, which pays down USDC debt there.`, risky: !fromVault }];
        }
        case "WithdrawFunds": return [{ text: "Withdraw USDC from Phoenix.", risky: true }];
        default: return [{ text: `Phoenix instruction ${name ?? "Cairn doesn't recognise"}. Check it in the Squads app before approving.`, risky: true }];
      }
    }
    if (pid === ATA_PROGRAM && ix.data[0] === 1) {
      // CreateIdempotent. Accounts: 0 payer, 1 new account, 2 owner, 3 mint.
      const forVault = !!ix.keys[2]?.pubkey.equals(ctx.vault);
      return [{ text: forVault
        ? "Open the vault's account for Phoenix's USDC deposit token if it doesn't exist yet (one-time; the vault pays a small rent deposit)."
        : `Open a token account owned by ${ix.keys[2] ? short(ix.keys[2].pubkey) : "an unknown key"}, which is NOT the vault.`, risky: !forVault }];
    }
    if (pid === EMBER_PROGRAM && Array.from(ix.data.slice(0, 8)).join(",") === EMBER_DEPOSIT) {
      // Accounts: 0 = owner of the USDC (signer). Data: [8..16] amount, 6 decimals.
      const fromVault = !!ix.keys[0]?.pubkey.equals(ctx.vault);
      return [{ text: `Convert ${usdc(ix.data)} of the vault's USDC into Phoenix's deposit token, one for one.`, risky: !fromVault }];
    }
    return [{ text: `Unrecognised instruction on program ${short(pid)}. Check it in the Squads app before approving.`, risky: true }];
  });

const usdc = (data: Uint8Array) =>
  data.length >= 16 ? `${(Number(Buffer.from(data).readBigUInt64LE(8)) / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 })} USDC` : "USDC";

const unsignedWire = async (c: Connection, feePayer: PublicKey, ixs: TransactionInstruction[]) => {
  const { blockhash, lastValidBlockHeight } = await c.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer, blockhash, lastValidBlockHeight }).add(...ixs);
  return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
};

const requireMember = async (c: Connection, multisigPda: PublicKey, wallet: PublicKey) => {
  const ms = await fetchMultisig(c, multisigPda);
  if (!ms.members.some((m) => m.key.equals(wallet)))
    throw new FlowError(`Wallet ${short(wallet)} isn't a member of this multisig. Connect a member wallet to propose, approve or execute.`);
  return ms;
};

/** Refuse early, in plain words, when the signing wallet can't pay for the step. */
const requireWalletSol = async (c: Connection, wallet: PublicKey, needSol: number, what: string) => {
  const have = (await c.getBalance(wallet, "confirmed")) / 1e9;
  if (have < needSol)
    throw new FlowError(`Your wallet has ${have.toLocaleString("en-US", { maximumFractionDigits: 4 })} SOL. ${what} needs about ${needSol} SOL. Add SOL to ${short(wallet)} and try again.`);
};
// Rough costs: register = Phoenix trader rent (~0.028, mostly refundable) + fee;
// propose = Squads transaction + proposal account rent (a few thousandths) + fee;
// approve/execute = network fee only.
export const WALLET_SOL_NEEDED = { register: 0.03, propose: 0.01, vote: 0.0001 } as const;

export interface BuiltTx { tx: string; summary: { text: string; risky: boolean }[]; index?: string }

/** Step 1: any wallet pays to register the vault as a Phoenix trader. */
export const buildRegisterForWallet = async (c: Connection, multisigPda: PublicKey, wallet: PublicKey): Promise<BuiltTx> => {
  const vault = getVaultPda(multisigPda, 0);
  if ((await readHedgeState(vault)).registered) throw new FlowError("This vault is already registered on Phoenix. Go to step 2.");
  await requireWalletSol(c, wallet, WALLET_SOL_NEEDED.register, "Registering the vault (mostly refundable rent, plus the fee)");
  const built = await phoenix().api.exchange().buildRegisterIxs({ traderAuthority: vault.toBase58(), txFeePayer: wallet.toBase58() });
  const signers = new Set(built.instructions.flatMap((ix) => ix.keys.filter((k) => k.isSigner).map((k) => k.pubkey)));
  if (signers.has(vault.toBase58())) throw new FlowError("Phoenix now asks the vault to sign registration; register through a Squads proposal instead.");
  return {
    tx: await unsignedWire(c, wallet, built.instructions.map(toWeb3Ix)),
    summary: [{ text: `Register vault ${short(vault)} as a Phoenix trader. Your wallet pays about 0.028 SOL (mostly refundable rent); the vault doesn't sign and no funds move.`, risky: false }],
  };
};

/** Step 2: a member proposes deposit + DelegateTrader(keeper), and approves it in the same transaction. */
export const buildProtectProposal = async (
  c: Connection, multisigPda: PublicKey, wallet: PublicKey, amountSol: number, keeper: PublicKey,
): Promise<BuiltTx> => {
  if (!(amountSol > 0)) throw new FlowError("Enter how much SOL to protect.");
  await requireMember(c, multisigPda, wallet);
  const vault = getVaultPda(multisigPda, 0);
  const state = await readHedgeState(vault);
  if (!state.registered) throw new FlowError("Register the vault on Phoenix first (step 1).");
  const vaultSol = (await c.getBalance(vault)) / 1e9;
  if (vaultSol < amountSol + 0.01)
    throw new FlowError(`The vault holds ${vaultSol.toFixed(4)} SOL. Keep about 0.01 SOL for Phoenix rent, so protect at most ${Math.max(0, vaultSol - 0.01).toFixed(2)} SOL.`);
  const { ixs: deposit } = await buildNativeSolDepositIxs(vault, solToLamports(amountSol));
  const delegate = await buildDelegateTraderIx(vault, keeper);
  return proposeInner(c, multisigPda, wallet, [...deposit, delegate], "Cairn: protect", keeper);
};

/** Create + approve a vault proposal wrapping `inner`, with a plain-words summary. */
const proposeInner = async (
  c: Connection, multisigPda: PublicKey, wallet: PublicKey, inner: TransactionInstruction[], memo: string, keeper?: PublicKey,
): Promise<BuiltTx> => {
  const vault = getVaultPda(multisigPda, 0);
  await requireWalletSol(c, wallet, WALLET_SOL_NEEDED.propose, "Creating a proposal (rent for its on-chain record, plus the fee)");
  const index = await nextTransactionIndex(c, multisigPda);
  const { blockhash } = await c.getLatestBlockhash("confirmed");
  const ixs = buildProposeIxs({ multisigPda, vaultPda: vault, transactionIndex: index, creator: wallet, innerIxs: inner, recentBlockhash: blockhash, memo });
  return {
    tx: await unsignedWire(c, wallet, ixs),
    index: index.toString(),
    summary: [
      { text: `Create proposal #${index} for the vault and cast your approval.`, risky: false },
      ...describeInstructions(inner, { vault, keeper }),
    ],
  };
};

/** Instructions for "Stop protection": revoke the keeper, then buy back the short as the vault. */
export const buildStopInner = async (c: Connection, vault: PublicKey) => {
  const state = await readHedgeState(vault);
  if (!state.registered) throw new FlowError("This vault isn't registered on Phoenix, so there's nothing to stop.");
  if (state.shortSol < 0) throw new FlowError("The vault holds a long SOL perp, which Cairn never opens. Close it in Phoenix directly.");
  const trader = await readTraderAccount(c, vault);
  const delegated = !!trader && !trader.positionAuthority.equals(vault);
  if (!delegated && state.shortSol <= 0) throw new FlowError("Protection is already off: no keeper has trading rights and no short is open.");
  const inner: TransactionInstruction[] = [];
  // Revoke first, in the same transaction, so the keeper can't reopen the short in between.
  if (delegated) inner.push(await buildDelegateTraderIx(vault, vault));
  if (state.shortSol > 0) inner.push(await buildMarketOrderIx({ vault, signer: vault, side: "cover", baseUnits: formatSol(state.shortSol) }));
  return { inner, state, delegated };
};

/** Unwind step 1: one proposal takes trading back from the keeper and closes the short. */
export const buildStopProposal = async (c: Connection, multisigPda: PublicKey, wallet: PublicKey, keeper?: PublicKey): Promise<BuiltTx> => {
  await requireMember(c, multisigPda, wallet);
  const { inner } = await buildStopInner(c, getVaultPda(multisigPda, 0));
  return proposeInner(c, multisigPda, wallet, inner, "Cairn: stop protection", keeper);
};

/** Debt guard: one proposal moves USDC from the vault into its Phoenix account to pay down USDC debt. */
export const buildTopUpProposal = async (
  c: Connection, multisigPda: PublicKey, wallet: PublicKey, amountUsdc: number, keeper?: PublicKey,
): Promise<BuiltTx> => {
  if (!(amountUsdc > 0)) throw new FlowError("Enter how much USDC to add.");
  await requireMember(c, multisigPda, wallet);
  const vault = getVaultPda(multisigPda, 0);
  if (!(await readHedgeState(vault)).registered) throw new FlowError("This vault isn't registered on Phoenix yet, so there's no account to top up.");
  const held = await getVaultUsdc(c, vault);
  if (held < amountUsdc)
    throw new FlowError(`The vault holds ${held.toLocaleString("en-US", { maximumFractionDigits: 2 })} USDC. Send USDC to the vault first, or top up less.`);
  if ((await c.getBalance(vault)) < 3_000_000)
    throw new FlowError("The vault needs about 0.003 SOL to open its Phoenix deposit-token account. Send a little SOL to the vault first.");
  const inner = await buildUsdcDepositIxs(vault, BigInt(Math.round(amountUsdc * 1e6)));
  return proposeInner(c, multisigPda, wallet, inner, "Cairn: USDC top-up", keeper);
};

/** Unwind step 2: one proposal moves SOL from Phoenix back into the vault. */
export const buildWithdrawProposal = async (
  c: Connection, multisigPda: PublicKey, wallet: PublicKey, amountSol?: number, keeper?: PublicKey,
): Promise<BuiltTx> => {
  await requireMember(c, multisigPda, wallet);
  const vault = getVaultPda(multisigPda, 0);
  const state = await readHedgeState(vault);
  if (!state.registered || state.protectedSol <= 0) throw new FlowError("There's no SOL in the vault's Phoenix account to withdraw.");
  if (state.shortSol > 0) throw new FlowError("Stop protection first. The short is still open, and the SOL is what backs it.");
  if (state.quoteCollateralUsd < -0.01)
    throw new FlowError(`The vault's Phoenix account owes $${(-state.quoteCollateralUsd).toFixed(2)} in USDC from short losses or funding. Phoenix keeps SOL back against that debt. Deposit USDC to the account first, or withdraw less.`);
  if (state.cooldown) {
    const left = state.cooldown.lastDepositSlot + state.cooldown.cooldownPeriodInSlots - (await c.getSlot("confirmed"));
    if (left > 0) throw new FlowError(`Phoenix holds new deposits for a short cooldown. Try again in about ${Math.max(1, Math.ceil((left * 0.4) / 60))} minutes.`);
  }
  const amount = amountSol && amountSol > 0 ? Math.min(amountSol, state.protectedSol) : state.protectedSol;
  const ix = await buildVaultWithdrawNativeSolIx(vault, BigInt(Math.floor(amount * 1e9 + 1e-6)));
  return proposeInner(c, multisigPda, wallet, [ix], "Cairn: withdraw SOL", keeper);
};

export interface ProposalView {
  index: string;
  status: string;
  approvals: string[];
  threshold: number;
  summary: { text: string; risky: boolean }[];
}

/**
 * Recent Cairn proposals with decoded contents (newest first): those whose vault transaction
 * calls Phoenix. A team's other Squads proposals (payroll, config changes) belong in the Squads
 * app; counting them here made a new treasury look half-protected. Looks back `scan` indexes.
 */
export const listProposals = async (c: Connection, multisigPda: PublicKey, keeper?: PublicKey, n = 5, scan = 12): Promise<ProposalView[]> => {
  const ms = await fetchMultisig(c, multisigPda);
  const vault = getVaultPda(multisigPda, 0);
  const last = BigInt(ms.transactionIndex.toString());
  const out: ProposalView[] = [];
  const stop = last - BigInt(scan);
  for (let i = last; i > 0n && i > stop && out.length < n; i--) {
    try {
      // Read the vault transaction first: anything that doesn't call Phoenix isn't Cairn's.
      // Config changes and batches have no vault transaction at all, so they're skipped too.
      const vt = await multisig.accounts.VaultTransaction.fromAccountAddress(c, multisig.getTransactionPda({ multisigPda, index: i })[0]).catch(() => null);
      if (!vt) continue;
      const keys = vt.message.accountKeys;
      if (!vt.message.instructions.some((ix) => keys[ix.programIdIndex]?.toBase58() === PHOENIX_PROGRAM)) continue;
      const p = await multisig.accounts.Proposal.fromAccountAddress(c, getProposalPda(multisigPda, i));
      const summary = describeInstructions(
        vt.message.instructions.map((ix) => ({
          programId: keys[ix.programIdIndex]!,
          keys: Array.from(ix.accountIndexes).map((k) => ({ pubkey: keys[k]! })),
          data: Uint8Array.from(ix.data),
        })),
        { vault, keeper },
      );
      out.push({ index: i.toString(), status: p.status.__kind, approvals: p.approved.map((a) => a.toBase58()), threshold: ms.threshold, summary });
    } catch {
      // No proposal account for this index (closed or never created).
    }
  }
  return out;
};

export const buildApproveForWallet = async (c: Connection, multisigPda: PublicKey, wallet: PublicKey, index: bigint): Promise<BuiltTx> => {
  await requireMember(c, multisigPda, wallet);
  await requireWalletSol(c, wallet, WALLET_SOL_NEEDED.vote, "Signing this (network fee)");
  return { tx: await unsignedWire(c, wallet, [buildApproveIx(multisigPda, index, wallet)]), summary: [{ text: `Approve proposal #${index}.`, risky: false }] };
};

export const buildExecuteForWallet = async (c: Connection, multisigPda: PublicKey, wallet: PublicKey, index: bigint): Promise<BuiltTx> => {
  await requireMember(c, multisigPda, wallet);
  await requireWalletSol(c, wallet, WALLET_SOL_NEEDED.vote, "Signing this (network fee)");
  const { instruction, lookupTableAccounts } = await buildExecuteIx(c, multisigPda, index, wallet);
  if (lookupTableAccounts.length) throw new FlowError("This proposal uses lookup tables; execute it in the Squads app.");
  return { tx: await unsignedWire(c, wallet, [executeComputeLimitIx(), instruction]), summary: [{ text: `Execute proposal #${index}. The vault signs its instructions on-chain.`, risky: false }] };
};
