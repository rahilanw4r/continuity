import * as vscode from "vscode";
import { AdapterCapabilities, EditorAdapter, EditorId } from "./adapter-contract";

abstract class BaseEditorAdapter implements EditorAdapter {
  abstract readonly id: EditorId;
  constructor(protected readonly appName: string) {}

  detect(): AdapterCapabilities {
    const detected = this.matches(this.appName.toLowerCase());
    const officialExtension = vscode.extensions.all.some(extension =>
      /antigravity/i.test(extension.id + " " + String(extension.packageJSON?.displayName ?? ""))
    );
    const nativeStorePlatform = ["win32", "darwin", "linux"].includes(process.platform);
    const canSwitchSession = detected && officialExtension && nativeStorePlatform;
    return {
      editor: this.id,
      detected,
      canStoreExtensionSecrets: true,
      canReadActiveIdentity: false,
      canEnumerateAccounts: false,
      canSwitchSession,
      reason: !detected
        ? "This editor was not detected."
        : !officialExtension
          ? "Editor detected, but the official Antigravity extension is not installed. Native session switching is disabled."
          : canSwitchSession
            ? "The Antigravity native credential-store adapter is available. A switch still requires identity validation and editor reload."
            : "No supported native credential-store provider is available on this platform."
    };
  }

  protected abstract matches(name: string): boolean;
}

export class AntigravityAdapter extends BaseEditorAdapter {
  readonly id = "antigravity" as const;
  protected matches(name: string): boolean { return name.includes("antigravity"); }
}

export class VisualStudioCodeAdapter extends BaseEditorAdapter {
  readonly id = "vscode" as const;
  protected matches(name: string): boolean { return name.includes("visual studio code") || name === "code"; }
}

export class CursorAdapter extends BaseEditorAdapter {
  readonly id = "cursor" as const;
  protected matches(name: string): boolean { return name.includes("cursor"); }
}

export function detectEditorAdapters(): AdapterCapabilities[] {
  const appName = vscode.env.appName;
  return [
    new AntigravityAdapter(appName).detect(),
    new VisualStudioCodeAdapter(appName).detect(),
    new CursorAdapter(appName).detect()
  ];
}
