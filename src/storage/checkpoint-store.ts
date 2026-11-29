import * as vscode from "vscode";
import { Checkpoint } from "../continuity/types";

export class CheckpointStore {
  private readonly directory: vscode.Uri;

  constructor(context: vscode.ExtensionContext) {
    this.directory = vscode.Uri.joinPath(context.globalStorageUri, "checkpoints");
  }

  async save(checkpoint: Checkpoint): Promise<void> {
    await vscode.workspace.fs.createDirectory(this.directory);
    const file = vscode.Uri.joinPath(this.directory, `${checkpoint.id}.json`);
    await vscode.workspace.fs.writeFile(file, Buffer.from(JSON.stringify(checkpoint, null, 2), "utf8"));
  }

  async get(id: string): Promise<Checkpoint | undefined> {
    try {
      const file = vscode.Uri.joinPath(this.directory, `${id}.json`);
      const bytes = await vscode.workspace.fs.readFile(file);
      const parsed = JSON.parse(Buffer.from(bytes).toString("utf8")) as Checkpoint;
      if (parsed.schemaVersion === 1 && parsed.id) return parsed;
    } catch {
      return undefined;
    }
    return undefined;
  }

  async list(): Promise<Checkpoint[]> {
    try {
      const entries = await vscode.workspace.fs.readDirectory(this.directory);
      const files = entries.filter(([name, type]) => name.endsWith(".json") && type === vscode.FileType.File).map(([name]) => name);
      const checkpoints: Checkpoint[] = [];
      for (const name of files) {
        try {
          const bytes = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(this.directory, name));
          const parsed = JSON.parse(Buffer.from(bytes).toString("utf8")) as Checkpoint;
          if (parsed.schemaVersion === 1 && parsed.id) checkpoints.push(parsed);
        } catch {
          // Ignore one damaged checkpoint without hiding the rest.
        }
      }
      return checkpoints.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } catch {
      return [];
    }
  }
}
