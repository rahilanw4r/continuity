import { describe, expect, it } from "vitest";
import { extractCredentialEmail } from "../src/accounts/native-account-vault";
import { parseUsagePayload } from "../src/quota/usage-provider";
import { recommendNextAccount } from "../src/rotation/rotation-engine";
import { ProAccount } from "../src/accounts/native-account-vault";
import { AccountQuotaSnapshot } from "../src/quota/quota-types";

function jwt(email: string): string {
  const payload = Buffer.from(JSON.stringify({ email })).toString("base64url");
  return "header." + payload + ".signature";
}

describe("native account identity parsing", () => {
  it("extracts a verified email claim from an ID token payload", () => {
    expect(extractCredentialEmail(JSON.stringify({ id_token: jwt("Test@Example.com"), refresh_token: "redacted" }))).toBe("test@example.com");
  });
  it("rejects credentials with no identity", () => {
    expect(extractCredentialEmail(JSON.stringify({ access_token: "not-an-id-token" }))).toBeUndefined();
  });
  it("rejects oversized credential blobs", () => {
    expect(extractCredentialEmail("x".repeat(70000))).toBeUndefined();
  });
});

describe("quota normalization", () => {
  it("normalizes 5-hour and weekly buckets without inventing missing percentages", () => {
    const payload = {
      command: { data: { groups: [{ name: "Gemini", buckets: [
        { name: "5-hour", window: "5-hour", remaining_fraction: 0.75, reset_time: "2027-01-01T00:00:00Z" },
        { name: "Weekly", window: "weekly", remaining_fraction: null, reset_time: "2027-01-02T00:00:00Z" }
      ] }] } }
    };
    const snapshot = parseUsagePayload(JSON.stringify(payload), "id-1", "a@example.com");
    expect(snapshot.buckets[0].remainingPercent).toBe(75);
    expect(snapshot.buckets[0].window).toBe("five-hour");
    expect(snapshot.buckets[1].remainingPercent).toBeUndefined();
    expect(snapshot.buckets[1].confidence).toBe("unknown");
  });
});

describe("quota-aware account recommendation", () => {
  it("prefers pinned accounts with fresh, positive quota snapshots", () => {
    const accounts: ProAccount[] = [
      { id: "active", email: "active@example.com", label: "Active", group: "Work", pinned: false, createdAt: new Date().toISOString(), status: "ready", credentialStored: true },
      { id: "candidate", email: "candidate@example.com", label: "Candidate", group: "Work", pinned: true, createdAt: new Date().toISOString(), status: "ready", credentialStored: true }
    ];
    const snapshot: AccountQuotaSnapshot = {
      accountId: "candidate", email: "candidate@example.com", checkedAt: new Date().toISOString(), source: "agy-local-usage",
      buckets: [{ id: "b", label: "5-hour", family: "Gemini", window: "five-hour", remainingPercent: 42, checkedAt: new Date().toISOString(), source: "agy-local-usage", confidence: "reported" }]
    };
    expect(recommendNextAccount(accounts, new Map([["candidate", snapshot]]), "active")?.account.id).toBe("candidate");
  });
});
