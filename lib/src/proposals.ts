// Squads v4 proposal builders: wrap instructions the vault must sign into a
// vault transaction + proposal, then approve and execute.
import * as multisig from "@sqds/multisig";
import {
  ComputeBudgetProgram, Connection, PublicKey, Transaction, TransactionInstruction, TransactionMessage,
} from "@solana/web3.js";
import { SQUADS_PROGRAM_ID } from "./squads";

export const SOLANA_TX_LIMIT = 1232;

export const getTransactionPda = (multisigPda: PublicKey, index: bigint) =>
  multisig.getTransactionPda({ multisigPda, index })[0];
export const getProposalPda = (multisigPda: PublicKey, transactionIndex: bigint) =>
  multisig.getProposalPda({ multisigPda, transactionIndex })[0];

/** Next free transaction index for a multisig. */
export const nextTransactionIndex = async (connection: Connection, multisigPda: PublicKey) => {
  const ms = await multisig.accounts.Multisig.fromAccountAddress(connection, multisigPda);
  return BigInt(ms.transactionIndex.toString()) + 1n;
};

/**
 * Instructions a member sends to propose `innerIxs` for the vault: create the
 * vault transaction, open the proposal, and (optionally) cast their approval.
 */
export const buildProposeIxs = (params: {
  multisigPda: PublicKey;
  vaultPda: PublicKey;
  transactionIndex: bigint;
  creator: PublicKey;
  innerIxs: TransactionInstruction[];
  recentBlockhash: string;
  approve?: boolean;
  memo?: string;
}): TransactionInstruction[] => {
  const { multisigPda, vaultPda, transactionIndex, creator, innerIxs, recentBlockhash } = params;
  const transactionMessage = new TransactionMessage({ payerKey: vaultPda, recentBlockhash, instructions: innerIxs });
  const ixs = [
    multisig.instructions.vaultTransactionCreate({
      multisigPda, transactionIndex, creator, vaultIndex: 0, ephemeralSigners: 0, transactionMessage, memo: params.memo,
    }),
    multisig.instructions.proposalCreate({ multisigPda, transactionIndex, creator }),
  ];
  if (params.approve ?? true) ixs.push(multisig.instructions.proposalApprove({ multisigPda, transactionIndex, member: creator }));
  return ixs;
};

export const buildApproveIx = (multisigPda: PublicKey, transactionIndex: bigint, member: PublicKey) =>
  multisig.instructions.proposalApprove({ multisigPda, transactionIndex, member });

/**
 * Compute limit for an execute transaction. The default is 200k per top-level instruction, and an
 * execute is one instruction. Squads itself costs ~41k (measured on the live protect execute: 67,329
 * total vs ~26.5k inside Phoenix), and a Phoenix market order costs 120k–145k depending on the book,
 * so "stop" would land at ~190–197k: too close. A limit alone adds no fee; only a CU price would.
 */
export const EXECUTE_COMPUTE_UNITS = 400_000;
export const executeComputeLimitIx = () => ComputeBudgetProgram.setComputeUnitLimit({ units: EXECUTE_COMPUTE_UNITS });

/** Execute an approved vault transaction (reads the on-chain transaction account). */
export const buildExecuteIx = async (connection: Connection, multisigPda: PublicKey, transactionIndex: bigint, member: PublicKey) =>
  multisig.instructions.vaultTransactionExecute({ connection, multisigPda, transactionIndex, member });

/** Serialized legacy-transaction size in bytes (signatures counted as 64 bytes each). */
export const legacyTxSize = (feePayer: PublicKey, ixs: TransactionInstruction[], blockhash: string) => {
  const tx = new Transaction({ feePayer, recentBlockhash: blockhash }).add(...ixs);
  const message = tx.compileMessage();
  const sigs = message.header.numRequiredSignatures;
  const shortVecLen = (n: number) => (n < 0x80 ? 1 : n < 0x4000 ? 2 : 3);
  return shortVecLen(sigs) + sigs * 64 + message.serialize().length;
};

/**
 * Offline stand-in for `vaultTransactionExecute`, used to size the execute
 * transaction before the vault transaction exists on-chain. Account list
 * mirrors Squads v4: multisig, transaction, member, then the inner message's
 * accounts (signer flag stripped from the vault, which signs by PDA).
 */
export const approximateExecuteIx = (params: {
  multisigPda: PublicKey; vaultPda: PublicKey; transactionIndex: bigint; member: PublicKey; innerIxs: TransactionInstruction[];
}) => {
  const { multisigPda, vaultPda, transactionIndex, member, innerIxs } = params;
  const msg = new TransactionMessage({ payerKey: vaultPda, recentBlockhash: PublicKey.default.toBase58(), instructions: innerIxs })
    .compileToLegacyMessage();
  const inner = msg.accountKeys.map((pubkey, i) => ({ pubkey, isSigner: false, isWritable: msg.isAccountWritable(i) }));
  return new TransactionInstruction({
    programId: SQUADS_PROGRAM_ID,
    keys: [
      { pubkey: multisigPda, isSigner: false, isWritable: false },
      { pubkey: getTransactionPda(multisigPda, transactionIndex), isSigner: false, isWritable: true },
      { pubkey: member, isSigner: true, isWritable: false },
      ...inner,
    ],
    data: Buffer.alloc(8),
  });
};
