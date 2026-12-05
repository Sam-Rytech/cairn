import { createPhoenixClient, type PhoenixClient } from "@ellipsis-labs/rise";
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import { PHOENIX_API_URL, RPC_URL } from "./env";

let client: PhoenixClient | undefined;
/** HTTP-only Phoenix client (no websockets) for scripts. */
export const phoenix = (): PhoenixClient =>
  (client ??= createPhoenixClient({ apiUrl: PHOENIX_API_URL(), rpcUrl: RPC_URL(), ws: false }));

type ApiIx = { programId: string; keys: { pubkey: string; isSigner: boolean; isWritable: boolean }[]; data: number[] };

export const toWeb3Ix = (ix: ApiIx): TransactionInstruction =>
  new TransactionInstruction({
    programId: new PublicKey(ix.programId),
    keys: ix.keys.map((k) => ({ pubkey: new PublicKey(k.pubkey), isSigner: k.isSigner, isWritable: k.isWritable })),
    data: Buffer.from(ix.data),
  });

/** Accounts an API instruction set requires as signers. */
export const requiredSigners = (ixs: ApiIx[]): Set<string> =>
  new Set(ixs.flatMap((ix) => ix.keys.filter((k) => k.isSigner).map((k) => k.pubkey)));

export interface RegisterResult {
  signature: string;
  traderPda: string;
  alreadyRegistered: boolean;
}

/**
 * Register `authority` (may be an off-curve PDA such as a Squads vault) as a
 * Phoenix trader through the no-referral path. `feePayer` signs; Phoenix's
 * onboarder co-signs server side. Throws if Phoenix wants the authority to sign,
 * because a vault PDA can only sign via a Squads proposal.
 */
export const registerTrader = async (params: {
  connection: Connection;
  authority: PublicKey;
  feePayer: Keypair;
  maxPositions?: number;
}): Promise<RegisterResult> => {
  const built = await buildRegisterTx(params);
  if (!built.wire) return { signature: "", traderPda: built.traderPda, alreadyRegistered: true };
  const sent = await phoenix().api.exchange().sendRegisterIxs({
    transaction: built.wire,
    traderAuthority: params.authority.toBase58(),
    txFeePayer: params.feePayer.publicKey.toBase58(),
    maxPositions: built.maxPositions,
  });
  return { signature: sent.signature, traderPda: sent.traderPda, alreadyRegistered: false };
};

/**
 * Build the fee-payer-signed registration transaction (base64 wire) that
 * `send-register-ixs` expects, without sending it. `wire` is empty when the
 * trader already exists.
 */
export const buildRegisterTx = async (params: {
  connection: Connection;
  authority: PublicKey;
  feePayer: Keypair;
  maxPositions?: number;
}) => {
  const { connection, authority, feePayer, maxPositions } = params;
  const api = phoenix().api.exchange();
  const built = await api.buildRegisterIxs({
    traderAuthority: authority.toBase58(),
    txFeePayer: feePayer.publicKey.toBase58(),
    ...(maxPositions ? { maxPositions } : {}),
  });

  if (!built.includeRegisterTrader && built.instructions.length === 0) {
    return { wire: "", traderPda: built.traderPda, traderOnboarder: built.traderOnboarder, maxPositions: built.maxPositions };
  }

  const signers = requiredSigners(built.instructions);
  if (signers.has(authority.toBase58())) {
    throw new Error(
      `Phoenix requires the trader authority ${authority.toBase58()} to sign registration. ` +
        `A vault PDA cannot sign directly: route registration through a Squads proposal (U2 finding).`
    );
  }
  const unknown = [...signers].filter(
    (s) => s !== feePayer.publicKey.toBase58() && s !== built.traderOnboarder
  );
  if (unknown.length) throw new Error(`Unexpected required signers: ${unknown.join(", ")}`);

  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: feePayer.publicKey, recentBlockhash: blockhash });
  tx.add(...built.instructions.map(toWeb3Ix));
  tx.partialSign(feePayer);
  const wire = tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
  return { wire, traderPda: built.traderPda, traderOnboarder: built.traderOnboarder, maxPositions: built.maxPositions };
};

/** Phoenix trader state for an authority (empty snapshot if unregistered). */
export const getTraderState = (authority: PublicKey, traderPdaIndex = 0) =>
  phoenix().api.traders().getTraderStateSnapshot(authority.toBase58(), { traderPdaIndex });
