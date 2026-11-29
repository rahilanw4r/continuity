export interface Checkpoint {
  schemaVersion: 1;
  id: string;
  createdAt: string;
  workspace: { name: string; uri: string; activeFile?: string };
  session: { provider: "antigravity"; accountLabel?: string; conversationId?: string; continuityStatus: "manual-checkpoint" };
  context: { objective: string; summary: string; importantDecisions: string[]; instructions: string[] };
  progress: { completed: string[]; pending: string[]; knownIssues: string[]; nextAction: string };
  safety: { capturedFileContents: false; credentialsCaptured: false };
}
