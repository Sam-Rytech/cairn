// Free check for U2: does build-register-ixs accept an off-curve PDA and leave it as non-signer?
import { Keypair, PublicKey } from "@solana/web3.js";
import { getMultisigPda, getVaultPda, phoenix } from "@cairn/lib";

const vault = getVaultPda(getMultisigPda(Keypair.generate().publicKey), 0);
const payer = Keypair.generate().publicKey;
console.log("probe vault", vault.toBase58(), "on-curve:", PublicKey.isOnCurve(vault.toBytes()));
const built = await phoenix().api.exchange().buildRegisterIxs({ traderAuthority: vault.toBase58(), txFeePayer: payer.toBase58() });
console.log("traderPda", built.traderPda, "onboarder", built.traderOnboarder, "includeRegisterTrader", built.includeRegisterTrader);
for (const ix of built.instructions) {
  console.log(`\nprogram ${ix.programId}  data[${ix.data.length}] first byte ${ix.data[0]}`);
  for (const k of ix.keys) {
    const who = k.pubkey === vault.toBase58() ? "  <- VAULT" : k.pubkey === payer.toBase58() ? "  <- fee payer" : k.pubkey === built.traderOnboarder ? "  <- onboarder" : "";
    console.log(`  ${k.isSigner ? "S" : "-"}${k.isWritable ? "W" : "-"} ${k.pubkey}${who}`);
  }
}
process.exit(0);
