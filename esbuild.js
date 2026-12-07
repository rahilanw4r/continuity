const esbuild = require("esbuild");

async function main() {
  const context = await esbuild.context({
    entryPoints: ["src/extension.ts"],
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node20",
    outfile: "dist/extension.js",
    external: ["vscode"],
    sourcemap: true,
    minify: false,
    legalComments: "none"
  });

  if (process.argv.includes("--watch")) {
    await context.watch();
    return;
  }
  try {
    await context.rebuild();
  } finally {
    await context.dispose();
  }
}

main().catch(error => {
  process.stderr.write(String(error) + "\n");
  process.exitCode = 1;
});
