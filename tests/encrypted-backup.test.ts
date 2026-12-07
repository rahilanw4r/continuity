import { describe, expect, it } from "vitest";
import { EncryptedBackup } from "../src/security/encrypted-backup";

describe("EncryptedBackup", () => {
  const backup = new EncryptedBackup();
  const sample = { schema: "agam-pro-vault", version: 1, accounts: [{ email: "test@example.com" }] };

  it("round-trips a payload with a strong password", async () => {
    const encrypted = await backup.encrypt(sample, "correct horse battery");
    await expect(backup.decrypt(encrypted, "correct horse battery")).resolves.toEqual(sample);
    expect(encrypted).not.toContain("test@example.com");
  });

  it("rejects a wrong password", async () => {
    const encrypted = await backup.encrypt(sample, "correct horse battery");
    await expect(backup.decrypt(encrypted, "incorrect horse battery")).rejects.toThrow(/authentication failed/i);
  });

  it("rejects a modified ciphertext", async () => {
    const encrypted = await backup.encrypt(sample, "correct horse battery");
    const envelope = JSON.parse(encrypted) as { ciphertext: string };
    envelope.ciphertext = (envelope.ciphertext[0] === "A" ? "B" : "A") + envelope.ciphertext.slice(1);
    await expect(backup.decrypt(JSON.stringify(envelope), "correct horse battery")).rejects.toThrow();
  });

  it("rejects weak passwords and unsupported formats", async () => {
    await expect(backup.encrypt(sample, "short")).rejects.toThrow(/12 characters/i);
    await expect(backup.decrypt("{}", "correct horse battery")).rejects.toThrow(/unsupported/i);
  });
});
