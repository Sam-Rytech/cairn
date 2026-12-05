// Browser-safe half of keeper rule changes: the exact text a member signs.
import type { FundingRule } from "./keeperLogic";

export const RULE_LABEL: Record<FundingRule, string> = { always: "Always protect", whenPaid: "Protect when paid" };
export const RULE_MAX_AGE_MS = 10 * 60_000;

export interface RuleChange { multisig: string; rule: FundingRule; issuedAt: string }

/** Human-readable on purpose: wallets show it before signing. */
export const ruleMessage = (c: RuleChange) =>
  [
    "Cairn keeper rule change",
    `Multisig: ${c.multisig}`,
    `Rule: ${RULE_LABEL[c.rule]} (${c.rule})`,
    `Issued: ${c.issuedAt}`,
    "This signature changes no funds.",
  ].join("\n");

export const parseRuleMessage = (text: string): RuleChange | null => {
  const m = /^Cairn keeper rule change\nMultisig: (\S+)\nRule: .*\((always|whenPaid)\)\nIssued: (\S+)\nThis signature changes no funds\.$/.exec(text);
  return m ? { multisig: m[1]!, rule: m[2] as FundingRule, issuedAt: m[3]! } : null;
};
