import * as vscode from "vscode";
import { Checkpoint } from "./types";

async function ask(prompt: string, placeHolder: string): Promise<string | undefined> {
  return vscode.window.showInputBox({ prompt, placeHolder, ignoreFocusOut: true });
}

export async function createCheckpoint(): Promise<Checkpoint | undefined> {
  const workspace = vscode.workspace.workspaceFolders?.[0];
  if (!workspace) {
    void vscode.window.showWarningMessage("Open a project folder before creating a checkpoint.");
    return undefined;
  }

  const objective = await ask("What is the current task objective?", "Describe the outcome you are working toward.");
  if (objective === undefined) return undefined;
  const summary = await ask("Summarise the current AI conversation and relevant work.", "What has been discussed or implemented so far?");
  if (summary === undefined) return undefined;
  const completed = await ask("What has been completed?", "Separate items with semicolons.");
  if (completed === undefined) return undefined;
  const pending = await ask("What remains to be done?", "Separate items with semicolons.");
  if (pending === undefined) return undefined;
  const nextAction = await ask("What should the next agent do first?", "Give one concrete next action.");
  if (nextAction === undefined) return undefined;

  const editor = vscode.window.activeTextEditor;
  const activeFile = editor ? vscode.workspace.asRelativePath(editor.document.uri, false) : undefined;

  return {
    schemaVersion: 1,
    id: `cp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
    workspace: { name: workspace.name, uri: workspace.uri.toString(), ...(activeFile ? { activeFile } : {}) },
    session: { provider: "antigravity", continuityStatus: "manual-checkpoint" },
    context: { objective, summary, importantDecisions: [], instructions: [] },
    progress: { completed: splitItems(completed), pending: splitItems(pending), knownIssues: [], nextAction },
    safety: { capturedFileContents: false, credentialsCaptured: false }
  };
}

function splitItems(value: string): string[] {
  return value.split(";").map(item => item.trim()).filter(Boolean);
}
