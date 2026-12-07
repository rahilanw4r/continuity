import { createCipheriv, createDecipheriv, randomBytes, scrypt as scryptCallback } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const FORMAT = "agam-pro-backup";
const VERSION = 1;
const KEY_BYTES = 32;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

interface BackupEnvelope {
  format: typeof FORMAT;
  version: typeof VERSION;
  cipher: "aes-256-gcm";
  kdf: "scrypt";
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
}

/** Password-encrypted, authenticated backup. Passwords and derived keys are never persisted. */
export class EncryptedBackup {
  async encrypt(payload: unknown, password: string): Promise<string> {
    this.validatePassword(password);
    const serialized = JSON.stringify(payload);
    if (serialized === undefined) throw new Error("Backup payload cannot be serialized.");
    const plaintext = Buffer.from(serialized, "utf8");
    if (plaintext.byteLength > MAX_BACKUP_BYTES) throw new Error("Backup exceeds the 20 MiB safety limit.");

    const salt = randomBytes(SALT_BYTES);
    const iv = randomBytes(IV_BYTES);
    const key = await scrypt(password, salt, KEY_BYTES) as Buffer;
    try {
      const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
      const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
      const envelope: BackupEnvelope = {
        format: FORMAT,
        version: VERSION,
        cipher: "aes-256-gcm",
        kdf: "scrypt",
        salt: salt.toString("base64"),
        iv: iv.toString("base64"),
        tag: cipher.getAuthTag().toString("base64"),
        ciphertext: ciphertext.toString("base64")
      };
      return JSON.stringify(envelope, null, 2);
    } finally {
      key.fill(0);
      plaintext.fill(0);
    }
  }

  async decrypt(serialized: string, password: string): Promise<unknown> {
    this.validatePassword(password);
    if (Buffer.byteLength(serialized, "utf8") > MAX_BACKUP_BYTES * 2) {
      throw new Error("Backup file exceeds the supported size.");
    }

    let envelope: BackupEnvelope;
    try {
      envelope = JSON.parse(serialized) as BackupEnvelope;
    } catch {
      throw new Error("Backup file is not valid JSON.");
    }
    if (
      envelope?.format !== FORMAT ||
      envelope.version !== VERSION ||
      envelope.cipher !== "aes-256-gcm" ||
      envelope.kdf !== "scrypt"
    ) throw new Error("Unsupported or invalid backup format.");

    const salt = this.decode(envelope.salt, SALT_BYTES);
    const iv = this.decode(envelope.iv, IV_BYTES);
    const tag = this.decode(envelope.tag, TAG_BYTES);
    const ciphertext = this.decode(envelope.ciphertext);
    if (ciphertext.byteLength > MAX_BACKUP_BYTES) throw new Error("Backup payload exceeds the supported size.");

    const key = await scrypt(password, salt, KEY_BYTES) as Buffer;
    let plaintext: Buffer | undefined;
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
      decipher.setAuthTag(tag);
      plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      return JSON.parse(plaintext.toString("utf8")) as unknown;
    } catch {
      throw new Error("Backup authentication failed. The password may be wrong or the file may have been modified.");
    } finally {
      key.fill(0);
      plaintext?.fill(0);
      ciphertext.fill(0);
    }
  }

  private validatePassword(password: string): void {
    if (typeof password !== "string" || password.length < 12) {
      throw new Error("Use a backup password with at least 12 characters.");
    }
  }

  private decode(value: string, exactLength?: number): Buffer {
    if (typeof value !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) {
      throw new Error("Backup contains invalid binary data.");
    }
    const result = Buffer.from(value, "base64");
    if (exactLength !== undefined && result.byteLength !== exactLength) {
      throw new Error("Backup contains invalid cryptographic parameters.");
    }
    return result;
  }
}
