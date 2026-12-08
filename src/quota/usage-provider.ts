import { spawn } from "node:child_process";
import { AccountQuotaSnapshot, QuotaBucket, QuotaWindow } from "./quota-types";

function run(command: string, args: string[], env: NodeJS.ProcessEnv, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true, env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    const timer = setTimeout(() => { child.kill(); reject(new Error("Usage query timed out.")); }, timeoutMs);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", chunk => { stdout += chunk; if (stdout.length > 2_000_000) child.kill(); });
    child.stderr.on("data", chunk => { stderr += chunk; if (stderr.length > 8000) stderr = stderr.slice(-8000); });
    child.on("error", error => { clearTimeout(timer); reject(error); });
    child.on("close", code => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout);
      else reject(new Error(stderr.trim() || "The Antigravity usage command failed."));
    });
  });
}

function asResetTime(value: unknown): string | undefined {
  if (typeof value === "string" && Number.isFinite(Date.parse(value))) return new Date(value).toISOString();
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value < 10_000_000_000 ? value * 1000 : value;
    return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
  }
  if (value && typeof value === "object") {
    const item = value as { seconds?: string | number; nanos?: number };
    const seconds = Number(item.seconds);
    if (Number.isFinite(seconds)) return new Date(seconds * 1000 + (item.nanos ?? 0) / 1e6).toISOString();
  }
  return undefined;
}

export function parseUsagePayload(raw: string, accountId: string, email: string): AccountQuotaSnapshot {
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  const root = (parsed.command && typeof parsed.command === "object" ? parsed.command as Record<string, unknown> : parsed);
  const data = (root.data && typeof root.data === "object" ? root.data as Record<string, unknown> : root);
  const groups = Array.isArray(data.groups) ? data.groups : [];
  const checkedAt = new Date().toISOString();
  const buckets: QuotaBucket[] = [];
  for (const groupValue of groups) {
    if (!groupValue || typeof groupValue !== "object") continue;
    const group = groupValue as Record<string, unknown>;
    const family = String(group.name ?? group.label ?? group.model_family ?? "Antigravity");
    const rows = Array.isArray(group.buckets) ? group.buckets : [];
    for (const bucketValue of rows) {
      if (!bucketValue || typeof bucketValue !== "object") continue;
      const bucket = bucketValue as Record<string, unknown>;
      const rawFraction = bucket.remaining_fraction ?? bucket.remainingFraction;
      const fraction = typeof rawFraction === "number"
        ? rawFraction
        : typeof rawFraction === "string" && rawFraction.trim() !== ""
          ? Number(rawFraction) : Number.NaN;
      const remainingPercent = Number.isFinite(fraction) && fraction >= 0 && fraction <= 1
        ? Math.round(fraction * 1000) / 10
        : Number.isFinite(fraction) && fraction > 1 && fraction <= 100
          ? Math.round(fraction * 10) / 10 : undefined;
      const rawWindow = String(bucket.window ?? bucket.name ?? "").toLowerCase();
      const window: QuotaWindow = /week|7.?day/.test(rawWindow) ? "weekly"
        : /5.?h|five.?hour|rolling/.test(rawWindow) ? "five-hour" : "unknown";
      buckets.push({
        id: String(bucket.id ?? family + ":" + rawWindow + ":" + buckets.length),
        label: String(bucket.name ?? bucket.label ?? (window === "weekly" ? "Weekly" : window === "five-hour" ? "5-hour" : "Usage")),
        family, window, ...(remainingPercent !== undefined ? { remainingPercent } : {}),
        ...(asResetTime(bucket.reset_time ?? bucket.resetTime) ? { resetAt: asResetTime(bucket.reset_time ?? bucket.resetTime) } : {}),
        checkedAt, source: "agy-local-usage", confidence: remainingPercent === undefined ? "unknown" : "reported"
      });
    }
  }
  return { accountId, email, checkedAt, buckets, source: "agy-local-usage" };
}

function compareVersions(left: number[], right: number[]): number {
  for (let i = 0; i < 3; i++) {
    if ((left[i] ?? 0) !== (right[i] ?? 0)) return (left[i] ?? 0) - (right[i] ?? 0);
  }
  return 0;
}

export class UsageProvider {
  async readActiveAccountUsage(accountId: string, email: string, proxyOverride?: { mode: string; url?: string }): Promise<AccountQuotaSnapshot> {
    const env = { ...process.env };
    const config = proxyOverride ?? this.getProxyConfig();
    if (config.mode === "direct") {
      delete env.HTTP_PROXY; delete env.HTTPS_PROXY; delete env.ALL_PROXY;
      delete env.http_proxy; delete env.https_proxy; delete env.all_proxy;
    } else if (config.mode === "custom" && config.url) {
      env.HTTP_PROXY = config.url; env.HTTPS_PROXY = config.url;
      env.http_proxy = config.url; env.https_proxy = config.url;
      env.ALL_PROXY = config.url; env.all_proxy = config.url;
    }
    env.NO_PROXY = [env.NO_PROXY, env.no_proxy, "localhost", "127.0.0.1", "::1"].filter(Boolean).join(",");
    const executable = process.platform === "win32" ? "agy.exe" : "agy";
    const versionOutput = await run(executable, ["--version"], env, 8000);
    const version = versionOutput.match(/(\\d+)\\.(\\d+)\\.(\\d+)/);
    if (!version || compareVersions(version.slice(1).map(Number), [1, 5, 22]) < 0) {
      throw new Error("Quota CLI support requires Antigravity CLI 1.5.22 or later. Update agy, then refresh quota again.");
    }
    // Official non-interactive quota subcommand; never send /usage as a model prompt.
    const output = await run(executable, ["usage", "--json"], env, 20000);
    return parseUsagePayload(output, accountId, email);
  }

  private getProxyConfig(): { mode: string; url?: string } {
    // Environment variables are the least surprising default for the official local CLI.
    const mode = process.env.AGAM_PROXY_MODE ?? "system";
    const url = process.env.AGAM_PROXY_URL;
    return { mode, url };
  }
}
