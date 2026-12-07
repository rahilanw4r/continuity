import * as vscode from "vscode";
import { AdapterCapabilities, EditorAdapter, EditorId } from "./adapter-contract";

abstract class BaseEditorAdapter implements EditorAdapter {
  abstract readonly id: EditorId;
  constructor(protected readonly appName: string) {}

  detect(): AdapterCapabilities {
    const detected = this.matches(this.appName.toLowerCase());
    return {
      editor: this.id,
      detected,
      canStoreExtensionSecrets: true,
      canReadActiveIdentity: false,
      canEnumerateAccounts: false,
      canSwitchSession: false,
      reason: detected
        ? "Editor detected. This build has no verified public third-party session-switch API; account mutation is disabled."
        : "This editor was not detected."
    };
  }

  protected abstract matches(appName: string): boolean;
}

export class AntigravityAdapter extends BaseEditorAdapter {
  readonly id = "antigravity" as const;
  protected matches(name: string): boolean { return name.includes("antigravity"); }
}

export class VisualStudioCodeAdapter extends BaseEditorAdapter {
  readonly id = "vscode" as const;
  protected matches(name: string): boolean {
    return name.includes("visual studio code") || name === "code";
  }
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
