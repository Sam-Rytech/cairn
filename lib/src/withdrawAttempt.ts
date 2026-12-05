// Native SOL withdrawals from the vault's Phoenix account, and the Day 1 · 1.4
// evidence: the keeper tries to withdraw by signing in the vault's place.
// Phoenix must reject it: per Rise types, "a position authority cannot sign
// this instruction".
import {
  buildWithdrawNativeSolIx, decodeTrader, getPhoenixTraderSubaccountAddress, resolvePhoenixBuilderAddresses, type Authority,
} from "@ellipsis-labs/rise";
import { address } from "@solana/kit";
import { Connection, PublicKey, TransactionInstruction } from "@solana/web3.js";
import { phoenix } from "./phoenix";
import { kitToWeb3, type KitIx } from "./phoenixIxs";

export const traderAccountAddress = async (vault: PublicKey) =>
  new PublicKey(String(await getPhoenixTraderSubaccountAddress({
    authority: address(vault.toBase58()) as Authority, traderPdaIndex: 0, subaccountIndex: 0,
    phoenixProgramAddress: resolvePhoenixBuilderAddresses().phoenixProgramAddress,
  })));

/**
 * The vault's on-chain Phoenix trader account: who may trade on it right now
 * (`positionAuthority`) and when it last deposited. The API snapshot doesn't
 * carry the position authority, so read it from chain. null = not registered.
 */
export const decodeTraderAccount = (data: Uint8Array) => {
  const t = decodeTrader(data);
  return {
    authority: new PublicKey(String(t.authority)),
    positionAuthority: new PublicKey(String(t.positionAuthority)),
    traderPdaIndex: Number(t.traderPdaIndex),
    traderSubaccountIndex: Number(t.traderSubaccountIndex),
    lastDepositSlot: Number(t.lastDepositSlot),
  };
};

export const readTraderAccount = async (c: Connection, vault: PublicKey) => {
  const info = await c.getAccountInfo(await traderAccountAddress(vault), "confirmed");
  return info ? decodeTraderAccount(info.data) : null;
};

/**
 * WithdrawNativeSol of `lamports` of counted collateral from the vault's
 * Phoenix account to `destination` (the vault by default). Only the vault can
 * sign it, so it can only run through a Squads proposal.
 */
export const buildVaultWithdrawNativeSolIx = async (vault: PublicKey, lamports: bigint, destination: PublicKey = vault) => {
  const keys = await phoenix().api.exchange().getKeys();
  const addrs = resolvePhoenixBuilderAddresses();
  return kitToWeb3(buildWithdrawNativeSolIx({
    ...addrs,
    trader: address(vault.toBase58()) as Authority,
    traderAccount: address((await traderAccountAddress(vault)).toBase58()),
    perpAssetMap: address(keys.perpAssetMap),
    destination: address(destination.toBase58()),
    withdrawQueue: address(keys.withdrawQueue),
    globalTraderIndex: keys.globalTraderIndex.map((a) => address(a)),
    activeTraderBuffer: keys.activeTraderBuffer.map((a) => address(a)),
    action: { kind: "withoutExcess", lamports },
  } as never) as unknown as KitIx);
};

export const buildKeeperWithdrawAttemptIx = async (vault: PublicKey, keeper: PublicKey, lamports: bigint) => {
  const ix = await buildVaultWithdrawNativeSolIx(vault, lamports, keeper);
  // Swap the vault's signer slot for the keeper: the only way a keeper could try.
  return new TransactionInstruction({
    programId: ix.programId,
    data: ix.data,
    keys: ix.keys.map((k) => (k.pubkey.equals(vault) && k.isSigner ? { ...k, pubkey: keeper } : k)),
  });
};
