import * as fs from "fs";
import * as path from "path";
import * as http from "http";
import { createHash, randomBytes, timingSafeEqual } from "crypto";
import * as vscode from "vscode";
import { StoredGoogleCredential } from "./types";

export interface AntigravityOAuthConfig {
  clientId: string;
  clientSecret: string;
  scopes: string[];
  ideVersion: string;
}

/**
 * Reads only the OAuth configuration constants shipped with Antigravity.
 * The bundled application code is never evaluated or modified. This is an
 * undocumented integration and deliberately fails closed on unknown builds.
 */
export function loadAntigravityOAuthConfig(appRoot: string): AntigravityOAuthConfig {
  let bundle: string;
  let product: { ideVersion?: string; version?: string };
  try {
    bundle = fs.readFileSync(path.join(appRoot, "out", "main.js"), "utf8");
    product = JSON.parse(fs.readFileSync(path.join(appRoot, "product.json"), "utf8")) as typeof product;
  } catch {
    throw new Error("Could not inspect this Antigravity installation's OAuth configuration. Update CONTINUITY or Antigravity.");
  }

  const oauthBlock = bundle.match(/common\/oauthClient\.js[\\s\\S]{0,5000}/)?.[0];
  const clientId = oauthBlock?.match(/"([A-Za-z0-9-]+\.apps\.googleusercontent\.com)"/)?.[1];
  const clientSecret = oauthBlock?.match(/"(GOCSPX-[A-Za-z0-9_-]+)"/)?.[1];
  const scopes = [...new Set([...(oauthBlock || "").matchAll(/"(https:\/\/www\.googleapis\.com\/auth\/[A-Za-z0-9._-]+)"/g)].map(match => match[1]))];
  const ideVersion = product.ideVersion || product.version;

  if (!clientId || !clientSecret || !scopes.length || !ideVersion) {
    throw new Error("This Antigravity version uses an unrecognized OAuth configuration. CONTINUITY has not attempted sign-in.");
  }
  if (!scopes.some(scope => scope.endsWith("/userinfo.email") || scope.endsWith("/userinfo.profile"))) {
    throw new Error("Antigravity's OAuth scopes do not include Google identity verification. Account connection is disabled for this build.");
  }
  return { clientId, clientSecret, scopes, ideVersion };
}

function sameState(received: string | null, expected: string): boolean {
  if (!received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function requestToken(url: string, body: URLSearchParams): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(20000)
    });
  } catch {
    throw new Error("Google sign-in could not reach the authentication service. Check your network and retry.");
  }
  if (!response.ok) {
    throw new Error(response.status === 400 || response.status === 401
      ? "Google rejected the authorization response. Start the account connection again."
      : `Google token exchange failed (HTTP ${response.status}).`);
  }
  return await response.json() as Record<string, unknown>;
}

/** Adds a second Google account through Antigravity's own OAuth client and scopes. */
export async function authorizeGoogleAccount(
  config: AntigravityOAuthConfig,
  openExternal: (url: string) => Thenable<boolean>,
  cancellation: vscode.CancellationToken
): Promise<StoredGoogleCredential> {
  const state = randomBytes(32).toString("hex");
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  let resolveCode!: (code: string) => void;
  let rejectCode!: (error: Error) => void;
  const codePromise = new Promise<string>((resolve, reject) => {
    resolveCode = resolve;
    rejectCode = reject;
  });
  void codePromise.catch(() => undefined);

  const server = http.createServer((request, response) => {
    const callbackUrl = new URL(request.url || "/", "http://localhost");
    if (request.method !== "GET" || callbackUrl.pathname !== "/oauth2callback") {
      response.writeHead(404).end("Not found.");
      return;
    }
    if (!sameState(callbackUrl.searchParams.get("state"), state)) {
      response.writeHead(400, { "Cache-Control": "no-store" }).end("Invalid sign-in state. Return to CONTINUITY and retry.");
      return;
    }
    const oauthError = callbackUrl.searchParams.get("error");
    if (oauthError) {
      response.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" })
        .end("Google sign-in was cancelled. You can close this tab.");
      rejectCode(new Error("Google account connection was cancelled."));
      return;
    }
    const code = callbackUrl.searchParams.get("code");
    if (!code) {
      response.writeHead(400, { "Cache-Control": "no-store" }).end("Google did not return an authorization code.");
      return;
    }
    response.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" })
      .end("Google account authorization received. Return to Antigravity; you can close this tab.");
    resolveCode(code);
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("Could not start the local Google sign-in callback.");
  }
  const redirectUri = `http://localhost:${address.port}/oauth2callback`;
  const timer = setTimeout(() => rejectCode(new Error("Google sign-in timed out. Start the connection again.")), 180000);
  const cancellationSubscription = cancellation.onCancellationRequested(() => rejectCode(new Error("Google sign-in cancelled.")));

  try {
    const authorizationUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authorizationUrl.search = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: config.scopes.join(" "),
      access_type: "offline",
      prompt: "consent select_account",
      include_granted_scopes: "true",
      state,
      code_challenge: challenge,
      code_challenge_method: "S256"
    }).toString();

    if (!await openExternal(authorizationUrl.toString())) {
      throw new Error("Could not open the Google sign-in browser.");
    }

    const code = await codePromise;
    const tokenResponse = await requestToken("https://oauth2.googleapis.com/token", new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
      code_verifier: verifier
    }));

    if (typeof tokenResponse.access_token !== "string" ||
        typeof tokenResponse.refresh_token !== "string" ||
        typeof tokenResponse.expires_in !== "number" ||
        !Number.isFinite(tokenResponse.expires_in)) {
      throw new Error("Google did not provide a refreshable authorization. Reconnect and approve the requested access.");
    }

    const expiryDateSeconds = Math.floor(Date.now() / 1000) + tokenResponse.expires_in;
    return {
      accessToken: tokenResponse.access_token,
      refreshToken: tokenResponse.refresh_token,
      expiryDateSeconds,
      expiresAt: expiryDateSeconds * 1000,
      tokenType: typeof tokenResponse.token_type === "string" ? tokenResponse.token_type : "Bearer",
      scopes: config.scopes,
      isGcpTos: false
    };
  } finally {
    clearTimeout(timer);
    cancellationSubscription.dispose();
    server.closeAllConnections();
    server.close();
  }
}
