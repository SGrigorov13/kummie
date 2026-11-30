import { describe, expect, it } from "vitest";
import { canInvite, normaliseReferralCode, referralCode, referralReward } from "./referrals";

describe("Доведи приятел", () => {
  it("makes 8-character codes without look-alike letters", () => {
    const code = referralCode(new Uint8Array([0, 1, 2, 3, 30, 31, 200, 255]));
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(code).toHaveLength(8);
  });

  it("reads a typed code in any case, with spaces or dashes", () => {
    expect(normaliseReferralCode(" abcd-efgh ")).toBe("ABCDEFGH");
    expect(normaliseReferralCode("ABCD0EFG")).toBeNull(); // 0 is never used
    expect(normaliseReferralCode("short")).toBeNull();
  });

  it("rewards the friend's first order in steps of €30 (D-079)", () => {
    expect(referralReward(2999)).toBe(0);
    expect(referralReward(3000)).toBe(60);
    expect(referralReward(5999)).toBe(60);
    expect(referralReward(6000)).toBe(90);
    expect(referralReward(9000)).toBe(120);
    expect(referralReward(12_000)).toBe(150);
    expect(referralReward(15_000)).toBe(180);
    expect(referralReward(18_000)).toBe(210);
    expect(referralReward(30_000)).toBe(330); // no cap
  });

  it("lets customers aged 13 or more invite", () => {
    expect(canInvite("2013-11-30", "2026-11-30")).toBe(true);
    expect(canInvite("2013-12-01", "2026-11-30")).toBe(false);
    expect(canInvite(null, "2026-11-30")).toBe(false);
  });
});
