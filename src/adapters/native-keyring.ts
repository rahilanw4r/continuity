import * as vscode from "vscode";
import { spawn } from "node:child_process";
import * as path from "node:path";

const WINDOWS_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
$definition = @'
using System;
using System.Runtime.InteropServices;
public static class AgamCredentialManager {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  public struct CREDENTIAL {
    public int Flags;
    public int Type;
    public string TargetName;
    public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public int CredentialBlobSize;
    public IntPtr CredentialBlob;
    public int Persist;
    public int AttributeCount;
    public IntPtr Attributes;
    public string TargetAlias;
    public string UserName;
  }
  [DllImport("Advapi32.dll", EntryPoint="CredReadW", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern bool CredRead(string target, int type, int reserved, out IntPtr credential);
  [DllImport("Advapi32.dll", EntryPoint="CredWriteW", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern bool CredWrite(ref CREDENTIAL credential, int flags);
  [DllImport("Advapi32.dll", EntryPoint="CredDeleteW", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern bool CredDelete(string target, int type, int flags);
  [DllImport("Advapi32.dll", EntryPoint="CredFree")]
  public static extern void CredFree(IntPtr credential);
}
'@
Add-Type -TypeDefinition $definition
$action = '__ACTION__'
$target = 'gemini:antigravity'
if ($action -eq 'read') {
  $ptr = [IntPtr]::Zero
  if (-not [AgamCredentialManager]::CredRead($target, 1, 0, [ref]$ptr)) { exit 4 }
  try {
    $c = [Runtime.InteropServices.Marshal]::PtrToStructure($ptr, [type][AgamCredentialManager+CREDENTIAL])
    $bytes = New-Object byte[] $c.CredentialBlobSize
    [Runtime.InteropServices.Marshal]::Copy($c.CredentialBlob, $bytes, 0, $c.CredentialBlobSize)
    [Console]::Out.Write([Convert]::ToBase64String($bytes))
  } finally { [AgamCredentialManager]::CredFree($ptr) }
} elseif ($action -eq 'write') {
  $payload = [Console]::In.ReadToEnd()
  if ([String]::IsNullOrWhiteSpace($payload)) { throw 'Empty credential payload' }
  $bytes = [Text.Encoding]::UTF8.GetBytes($payload)
  if ($bytes.Length -gt 65536) { throw 'Credential exceeds 64 KiB' }
  $blob = [Runtime.InteropServices.Marshal]::AllocHGlobal($bytes.Length)
  try {
    [Runtime.InteropServices.Marshal]::Copy($bytes, 0, $blob, $bytes.Length)
    $c = New-Object AgamCredentialManager+CREDENTIAL
    $c.Flags = 0; $c.Type = 1; $c.TargetName = $target; $c.Comment = 'Antigravity Account Manager Pro'
    $c.CredentialBlobSize = $bytes.Length; $c.CredentialBlob = $blob; $c.Persist = 2
    $c.UserName = 'antigravity'
    if (-not [AgamCredentialManager]::CredWrite([ref]$c, 0)) { throw 'Credential Manager write failed' }
    [Console]::Out.Write('OK')
  } finally { [Runtime.InteropServices.Marshal]::ZeroFreeHGlobal($blob) }
} elseif ($action -eq 'delete') {
  [void][AgamCredentialManager]::CredDelete($target, 1, 0)
  [Console]::Out.Write('OK')
}
`;

interface ProcessResult { stdout: string; stderr: string; code: number | null; }

function run(command: string, args: string[], input?: string, timeoutMs = 12000): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const finish = (error?: Error, code: number | null = null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve({ stdout, stderr, code });
    };
    const timer = setTimeout(() => {
      child.kill();
      finish(new Error("Credential store operation timed out."));
    }, timeoutMs);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", chunk => { stdout += chunk; if (stdout.length > 100000) child.kill(); });
    child.stderr.on("data", chunk => { stderr += chunk; if (stderr.length > 8000) stderr = stderr.slice(-8000); });
    child.on("error", error => finish(error));
    child.on("close", code => finish(undefined, code));
    if (input !== undefined) child.stdin.end(input, "utf8");
    else child.stdin.end();
  });
}

export class NativeKeyring {
  constructor(private readonly context: vscode.ExtensionContext) {}

  async isAvailable(): Promise<boolean> {
    try { await this.read(); return true; }
    catch { return false; }
  }

  async read(): Promise<string> {
    if (process.platform === "win32") {
      const result = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_SCRIPT.replace("__ACTION__", "read")]);
      if (result.code !== 0 || !result.stdout.trim()) throw new Error("The Antigravity Credential Manager entry was not found.");
      return Buffer.from(result.stdout.trim(), "base64").toString("utf8");
    }
    if (process.platform === "darwin") {
      const script = this.context.asAbsolutePath(path.join("resources", "keychain.swift"));
      const result = await run("/usr/bin/swift", [script, "read"]);
      if (result.code !== 0 || !result.stdout.trim()) throw new Error("The Antigravity Keychain entry was not found.");
      return Buffer.from(result.stdout.trim(), "base64").toString("utf8");
    }
    if (process.platform === "linux") {
      const result = await run("secret-tool", ["lookup", "service", "gemini", "account", "antigravity"]);
      if (result.code !== 0 || !result.stdout.trim()) throw new Error("The Antigravity Secret Service entry was not found.");
      return result.stdout.trim();
    }
    throw new Error("This operating system has no supported Antigravity credential-store adapter.");
  }

  async write(rawCredential: string): Promise<void> {
    if (!rawCredential || Buffer.byteLength(rawCredential, "utf8") > 65536) throw new Error("Credential is empty or exceeds 64 KiB.");
    if (process.platform === "win32") {
      const result = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_SCRIPT.replace("__ACTION__", "write")], rawCredential);
      if (result.code !== 0 || !result.stdout.includes("OK")) throw new Error("Windows Credential Manager rejected the credential update.");
      return;
    }
    if (process.platform === "darwin") {
      const script = this.context.asAbsolutePath(path.join("resources", "keychain.swift"));
      const result = await run("/usr/bin/swift", [script, "write"], rawCredential);
      if (result.code !== 0 || !result.stdout.includes("OK")) throw new Error("macOS Keychain rejected the credential update.");
      return;
    }
    if (process.platform === "linux") {
      const result = await run("secret-tool", ["store", "--label=Antigravity Account Manager Pro", "service", "gemini", "account", "antigravity"], rawCredential);
      if (result.code !== 0) throw new Error("Linux Secret Service rejected the credential update.");
      return;
    }
    throw new Error("This operating system has no supported Antigravity credential-store adapter.");
  }

  async delete(): Promise<void> {
    if (process.platform === "win32") {
      const result = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_SCRIPT.replace("__ACTION__", "delete")]);
      if (result.code !== 0) throw new Error("Windows Credential Manager delete failed.");
      return;
    }
    if (process.platform === "darwin") {
      const script = this.context.asAbsolutePath(path.join("resources", "keychain.swift"));
      const result = await run("/usr/bin/swift", [script, "delete"]);
      if (result.code !== 0) throw new Error("macOS Keychain delete failed.");
      return;
    }
    if (process.platform === "linux") {
      const result = await run("secret-tool", ["clear", "service", "gemini", "account", "antigravity"]);
      if (result.code !== 0) throw new Error("Linux Secret Service delete failed.");
      return;
    }
    throw new Error("Unsupported operating system.");
  }
}
