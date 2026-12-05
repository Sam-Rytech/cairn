import {
  Side,
  buildDepositFlow,
  buildNativeSolDepositFlow,
  resolvePhoenixBuilderAddresses,
  type Authority,
  type PhoenixInstructionClient,
} from "@ellipsis-labs/rise";
import { address, type Address } from "@solana/kit";
import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import { phoenix } from "./phoenix";

/** Minimal shape of a @solana/kit instruction (what Rise builders return). */
export interface KitIx {
  programAddress: string;
  accounts?: readonly { address: string; role: number }[];
  data?: ArrayLike<number>;
}

/** Convert a kit instruction to web3.js v1 (AccountRole: bit 1 = signer, bit 0 = writable). */
export const kitToWeb3 = (ix: KitIx): TransactionInstruction =>
  new TransactionInstruction({
    programId: new PublicKey(ix.programAddress),
    keys: (ix.accounts ?? []).map((a) => ({
      pubkey: new PublicKey(a.address),
      isSigner: (a.role & 2) !== 0,
      isWritable: (a.role & 1) !== 0,
    })),
    data: Buffer.from(Uint8Array.from(ix.data ?? [])),
  });

let ixClient: PhoenixInstructionClient | undefined;
/** Instruction-builder client for the standalone Rise flows (mainnet addresses, RPC account reads). */
export const phoenixIxClient = (): PhoenixInstructionClient =>
  (ixClient ??= {
    addresses: resolvePhoenixBuilderAddresses(),
    fetchAccount: (a) => phoenix().rpc.accounts.fetchAccount(a),
    exchange: phoenix().exchange,
  });

const auth = (pk: PublicKey) => address(pk.toBase58()) as Authority;

export const LAMPORTS_PER_SOL_BI = 1_000_000_000n;
export const solToLamports = (sol: number): bigint => BigInt(Math.round(sol * 1e9));

/**
 * Instructions the Squads vault executes to deposit native SOL as Phoenix
 * collateral: ReallocTrader (vault pays rent) → transfer → SyncNative.
 */
export const buildNativeSolDepositIxs = async (vault: PublicKey, lamports: bigint) => {
  const flow = await buildNativeSolDepositFlow(
    { authority: auth(vault), lamports, traderPdaIndex: 0, subaccountIndex: 0 },
    phoenixIxClient()
  );
  return { ixs: flow.instructions.map((i) => kitToWeb3(i as KitIx)), traderAccount: String(flow.traderAccount) };
};

/** DelegateTrader: vault (current authority) hands position authority to `keeper`. */
export const buildDelegateTraderIx = async (vault: PublicKey, keeper: PublicKey) => {
  const ix = await phoenix().ixs.buildDelegateTrader({
    traderWallet: auth(vault),
    traderPdaIndex: 0,
    traderSubaccountIndex: 0,
    newPositionAuthority: address(keeper.toBase58()) as Address,
  });
  return kitToWeb3(ix as unknown as KitIx);
};

export type HedgeSide = "short" | "cover";

/**
 * Market (IOC) order on SOL-PERP on the vault's trader account. `signer` is the
 * position authority: the keeper while delegated, or the vault itself after a
 * revoke. "short" sells, "cover" buys back.
 */
export const buildMarketOrderIx = async (params: {
  vault: PublicKey;
  signer: PublicKey;
  side: HedgeSide;
  baseUnits: string;
  symbol?: string;
}) => {
  const client = phoenix();
  const symbol = params.symbol ?? "SOL";
  const orderPacket = await client.orderPackets.buildMarketOrderPacket({
    symbol,
    side: params.side === "short" ? Side.Ask : Side.Bid,
    baseUnits: params.baseUnits,
  });
  const ix = await client.ixs.buildPlaceMarketOrder({
    authority: auth(params.vault),
    positionAuthority: auth(params.signer),
    symbol: symbol as never,
    orderPacket,
    traderPdaIndex: 0,
  });
  return kitToWeb3(ix as unknown as KitIx);
};

/** Keeper-signed market order (keeper is the delegated position authority). */
export const buildKeeperMarketOrderIx = (params: { vault: PublicKey; keeper: PublicKey; side: HedgeSide; baseUnits: string; symbol?: string }) =>
  buildMarketOrderIx({ ...params, signer: params.keeper });

/**
 * USDC top-up for the debt guard: the vault moves `usdcUnits` (6 decimals) of
 * its own USDC into its Phoenix account. Rise flow: create the vault's ATA for
 * Phoenix's canonical token (idempotent, vault pays rent) → Ember deposit
 * (USDC → canonical token) → DepositFunds. All signed by the vault.
 */
export const buildUsdcDepositIxs = async (vault: PublicKey, usdcUnits: bigint) => {
  const flow = await buildDepositFlow({ authority: auth(vault), amount: usdcUnits, traderPdaIndex: 0 } as never, phoenixIxClient());
  return flow.instructions.map((i) => kitToWeb3(i as unknown as KitIx));
};
