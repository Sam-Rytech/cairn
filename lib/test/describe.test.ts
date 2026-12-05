import { describe, expect, it } from "vitest";
import { Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import { describeInstructions } from "../src/protectFlow";

const PHX = new PublicKey("EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih");
const vault = Keypair.generate().publicKey;
const keeper = Keypair.generate().publicKey;
const stranger = Keypair.generate().publicKey;
const filler = () => Keypair.generate().publicKey;
const phx = (data: number[], keys: PublicKey[] = [vault]) => ({ programId: PHX, keys: keys.map((pubkey) => ({ pubkey })), data: Uint8Array.from(data) });
const u64 = (n: bigint) => Array.from({ length: 8 }, (_, i) => Number((n >> BigInt(8 * i)) & 0xffn));

// Account layouts as the Rise 0.13 builders emit them (see scripts probe, 5 Dec):
// DelegateTrader: [program, …, …, traderWallet*, traderAccount, newPositionAuthority]
const DELEGATE = [3, 164, 192, 106, 119, 91, 122, 224];
const delegateTo = (to: PublicKey) => phx(DELEGATE, [PHX, filler(), filler(), vault, filler(), to]);
// PlaceMarketOrder: [program, …, …, positionAuthority*, traderAccount, …]; data [8] tag, [9] side, [11..19] lots
const ORDER = [90, 118, 192, 252, 192, 99, 39, 145];
const order = (signer: PublicKey, side: 0 | 1, lots: bigint) =>
  phx([...ORDER, 2, side, 0, ...u64(lots), 0, ...u64(lots), ...new Array(29).fill(0)], [PHX, filler(), filler(), signer, filler(), filler()]);
// WithdrawNativeSol: [program, …, …, trader*, traderAccount, perpAssetMap, destination, …]; data [8] tag, [9..17] lamports
const WITHDRAW = [201, 104, 187, 105, 80, 204, 84, 138];
const withdrawTo = (dest: PublicKey, lamports: bigint) =>
  phx([...WITHDRAW, 2, ...u64(lamports)], [PHX, filler(), filler(), vault, filler(), filler(), dest, filler()]);

describe("describeInstructions", () => {
  it("names a SOL transfer with its amount", () => {
    const ix = SystemProgram.transfer({ fromPubkey: vault, toPubkey: keeper, lamports: 100_000_000 });
    const [d] = describeInstructions([ix], { vault, keeper });
    expect(d!.text).toMatch(/Send 0\.1 SOL from the vault/);
    expect(d!.risky).toBe(false);
  });
  it("delegation to the Cairn keeper is safe; to anyone else is flagged", () => {
    expect(describeInstructions([delegateTo(keeper)], { vault, keeper })[0]).toMatchObject({ risky: false });
    const other = describeInstructions([delegateTo(stranger)], { vault, keeper })[0]!;
    expect(other.risky).toBe(true);
    expect(other.text).toMatch(/NOT the Cairn keeper/);
  });
  it("delegating back to the vault reads as taking rights back", () => {
    const d = describeInstructions([delegateTo(vault)], { vault, keeper })[0]!;
    expect(d.risky).toBe(false);
    expect(d.text).toMatch(/Take trading rights back/);
  });
  it("a vault buy-back closes the short; other orders are flagged", () => {
    const close = describeInstructions([order(vault, 0, 150n)], { vault, keeper })[0]!;
    expect(close).toMatchObject({ risky: false });
    expect(close.text).toMatch(/Buy back 1\.5 SOL/);
    expect(describeInstructions([order(vault, 1, 150n)], { vault, keeper })[0]!.risky).toBe(true);
    expect(describeInstructions([order(stranger, 0, 150n)], { vault, keeper })[0]!.risky).toBe(true);
  });
  it("withdrawing to the vault is fine; anywhere else is flagged", () => {
    const home = describeInstructions([withdrawTo(vault, 123_456_789n)], { vault })[0]!;
    expect(home).toMatchObject({ risky: false });
    expect(home.text).toMatch(/0\.1235 SOL .* back into the vault/);
    const away = describeInstructions([withdrawTo(keeper, 1_000_000_000n)], { vault, keeper })[0]!;
    expect(away.risky).toBe(true);
    expect(away.text).toMatch(/NOT the vault/);
  });
  it("USDC top-up (ATA + Ember + DepositFunds) reads as paying down debt; foreign owners are flagged", () => {
    const ATA = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
    const EMBER = new PublicKey("EMBERpYNE6ehWmXymZZS2skiFmCa9V5dp14e1iduM5qy");
    const amt = u64(25_000_000n);
    const ata = (owner: PublicKey) => ({ programId: ATA, keys: [vault, filler(), owner, filler()].map((pubkey) => ({ pubkey })), data: Uint8Array.from([1]) });
    const ember = (from: PublicKey) => ({ programId: EMBER, keys: [from, filler(), filler()].map((pubkey) => ({ pubkey })), data: Uint8Array.from([242, 35, 198, 137, 82, 225, 242, 182, ...amt]) });
    const deposit = (from: PublicKey) => phx([202, 39, 52, 211, 53, 20, 250, 88, ...amt], [PHX, filler(), filler(), from, filler()]);
    const out = describeInstructions([ata(vault), ember(vault), deposit(vault)], { vault });
    expect(out.map((o) => o.risky)).toEqual([false, false, false]);
    expect(out[1]!.text).toMatch(/Convert 25 USDC/);
    expect(out[2]!.text).toMatch(/Deposit 25 USDC .* pays down USDC debt/);
    expect(describeInstructions([ata(stranger), ember(stranger), deposit(stranger)], { vault }).map((o) => o.risky)).toEqual([true, true, true]);
  });
  it("flags unknown Phoenix instructions and unknown programs", () => {
    expect(describeInstructions([phx([1, 2, 3, 4, 5, 6, 7, 8])], { vault })[0]!.risky).toBe(true);
    const unknown = { programId: Keypair.generate().publicKey, keys: [], data: new Uint8Array() };
    expect(describeInstructions([unknown], { vault })[0]!.text).toMatch(/Unrecognised instruction/);
  });
  it("realloc and sync are explained in plain words", () => {
    const out = describeInstructions([phx([174, 248, 63, 35, 225, 236, 19, 204]), phx([155, 219, 36, 36, 239, 128, 21, 65])], { vault });
    expect(out.map((o) => o.risky)).toEqual([false, false]);
    expect(out[1]!.text).toMatch(/collateral/);
  });
});
