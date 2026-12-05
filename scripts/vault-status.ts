// Print the multisig, vault balance and Phoenix trader state.
import { Connection, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { RPC_URL, env, fetchMultisig, getTraderState, getVaultPda } from "@cairn/lib";

const connection = new Connection(RPC_URL(), "confirmed");
const multisigPda = new PublicKey(env("MULTISIG_PDA"));
const vault = getVaultPda(multisigPda, Number(env("VAULT_INDEX", "0")));
const ms = await fetchMultisig(connection, multisigPda);
console.log(`Multisig  ${multisigPda.toBase58()}  ${ms.threshold}-of-${ms.members.length}, tx index ${ms.transactionIndex}`);
console.log(`Vault     ${vault.toBase58()}  ${(await connection.getBalance(vault)) / LAMPORTS_PER_SOL} SOL`);
const state = await getTraderState(vault);
console.log(`Phoenix   slot ${state.slot}, subaccounts ${state.snapshot.subaccounts.length}`);
console.log(JSON.stringify(state.snapshot.subaccounts, null, 2));
