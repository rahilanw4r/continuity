import * as vscode from "vscode";
import { NativeAccountVault } from "./accounts/native-account-vault";
import { NativeKeyring } from "./adapters/native-keyring";
import { QuotaHistoryStore } from "./quota/quota-history-store";
import { ProDashboardProvider } from "./ui/pro-dashboard";
import { registerProCommands } from "./commands/pro-commands";
export function activate(context: vscode.ExtensionContext): void {
 const output=vscode.window.createOutputChannel("Antigravity Account Manager");
 const vault=new NativeAccountVault(context.globalState,context.secrets);
 const keyring=new NativeKeyring(context);
 const history=new QuotaHistoryStore(context.globalState);
 const dashboard=new ProDashboardProvider(vault,history,context.extensionUri);
 const commands=registerProCommands(context,vault,keyring,history,dashboard,output);
 context.subscriptions.push(output,vscode.window.registerWebviewViewProvider(ProDashboardProvider.viewType,dashboard,{webviewOptions:{retainContextWhenHidden:true}}),{dispose:()=>commands.dispose()},
 vscode.commands.registerCommand("continuity.refreshDashboard",()=>dashboard.refresh()),
 vscode.commands.registerCommand("continuity.manageAccounts",()=>vscode.commands.executeCommand("continuity.manageNativeAccounts")),
 vscode.commands.registerCommand("continuity.quickSwitch",()=>vscode.commands.executeCommand("continuity.switchNativeAccount")),
 vscode.commands.registerCommand("continuity.diagnoseEditorAdapters",async()=>{
  const detected=vscode.extensions.all.some(e=>/antigravity/i.test(e.id+" "+String(e.packageJSON?.displayName??"")));
  output.appendLine("Editor: "+vscode.env.appName+"\nAntigravity extension: "+detected+"\nOS: "+process.platform+"\nSaved accounts: "+(await vault.list()).length+"\nKeyring verification does not prove editor identity adoption.");
  output.show(true);
 }));
 output.appendLine("Antigravity Account Manager activated.");
 void commands.refreshActiveQuota(true); void dashboard.refresh();
}
export function deactivate():void{}
