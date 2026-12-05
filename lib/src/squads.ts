import * as multisig from "@sqds/multisig";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";

export const SQUADS_PROGRAM_ID = multisig.PROGRAM_ID;
const { Permissions } = multisig.types;

export const getVaultPda = (multisigPda: PublicKey, index = 0): PublicKey =>
  multisig.getVaultPda({ multisigPda, index })[0];

export const getMultisigPda = (createKey: PublicKey): PublicKey =>
  multisig.getMultisigPda({ createKey })[0];

/** Program treasury that receives Squads' multisig creation fee. */
export const getSquadsTreasury = async (connection: Connection): Promise<PublicKey> => {
  const [programConfigPda] = multisig.getProgramConfigPda({});
  const cfg = await multisig.accounts.ProgramConfig.fromAccountAddress(connection, programConfigPda);
  return cfg.treasury;
};

export const getSquadsCreationFeeLamports = async (connection: Connection): Promise<bigint> => {
  const [programConfigPda] = multisig.getProgramConfigPda({});
  const cfg = await multisig.accounts.ProgramConfig.fromAccountAddress(connection, programConfigPda);
  return BigInt(cfg.multisigCreationFee.toString());
};

export interface CreateMultisigParams {
  connection: Connection;
  creator: Keypair;
  members: PublicKey[];
  threshold: number;
}

/** Create a Squads v4 multisig (no config authority, no time lock). */
export const createMultisig = async ({ connection, creator, members, threshold }: CreateMultisigParams) => {
  if (threshold < 1 || threshold > members.length) throw new Error("bad threshold");
  const createKey = Keypair.generate();
  const multisigPda = getMultisigPda(createKey.publicKey);
  const signature = await multisig.rpc.multisigCreateV2({
    connection,
    treasury: await getSquadsTreasury(connection),
    createKey,
    creator,
    multisigPda,
    configAuthority: null,
    threshold,
    members: members.map((key) => ({ key, permissions: Permissions.all() })),
    timeLock: 0,
    rentCollector: null,
    sendOptions: { skipPreflight: false },
  });
  await connection.confirmTransaction(signature, "confirmed");
  return { signature, multisigPda, vaultPda: getVaultPda(multisigPda, 0) };
};

export const fetchMultisig = (connection: Connection, multisigPda: PublicKey) =>
  multisig.accounts.Multisig.fromAccountAddress(connection, multisigPda);
