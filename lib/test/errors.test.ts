import { describe, expect, it } from "vitest";
import { SourceError, classifyChainError, explainKeeperError, explainSendError, fromSource } from "../src/errors";

describe("classifyChainError", () => {
  it.each([
    ["Transaction simulation failed: Attempt to debit an account but found no record of a prior credit.", "no_sol"],
    ["Transfer: insufficient lamports 1000, need 2039280", "no_sol"],
    ["Transaction results in an account (1) with insufficient funds for rent", "no_sol"],
    ["Blockhash not found", "expired"],
    ["Signature 3x… has expired: block height exceeded", "expired"],
    ["TypeError: fetch failed", "network"],
    ["429 Too Many Requests", "network"],
    ["Server responded with 503 Service Unavailable", "network"],
    ["custom program error: 0x1771", "other"],
  ] as const)("%s → %s", (msg, kind) => expect(classifyChainError(msg)).toBe(kind));

  it("doesn't mistake numbers that merely contain 429 for rate limits", () => {
    expect(classifyChainError("slot 342950429 processed")).toBe("other");
  });
});

describe("plain-words explanations", () => {
  it("tells a wallet holder to add SOL, and leaves unknown errors for the caller", () => {
    expect(explainSendError("insufficient lamports")).toMatch(/Add a little SOL/);
    expect(explainSendError("custom program error: 0x1771")).toBeNull();
  });
  it("tells members to fund the keeper key, keeps unexpected keeper errors verbatim", () => {
    expect(explainKeeperError("Attempt to debit an account but found no record of a prior credit")).toMatch(/keeper key is out of SOL/);
    expect(explainKeeperError("vault is not a Phoenix trader yet")).toBe("vault is not a Phoenix trader yet");
  });
});

describe("fromSource", () => {
  it("tags failures with their source and keeps the first tag", async () => {
    const err = await fromSource("phoenix", Promise.reject(new Error("fetch failed"))).catch((e) => e);
    expect(err).toBeInstanceOf(SourceError);
    expect(err.source).toBe("phoenix");
    const again = await fromSource("solana", Promise.reject(err)).catch((e) => e);
    expect(again.source).toBe("phoenix");
    await expect(fromSource("solana", Promise.resolve(7))).resolves.toBe(7);
  });
});
