const { spawnSync } = require("node:child_process");
const path = require("node:path");

const target = process.argv[2] || "dir";
const windowsShellPaths = ["C:\\Windows\\System32\\WindowsPowerShell\\v1.0", "C:\\Windows\\System32"];
const env = {
  ...process.env,
  ELECTRON_BUILDER_CACHE: process.env.ELECTRON_BUILDER_CACHE || path.join(__dirname, "..", ".electron-builder-cache"),
};

if (process.platform === "win32") {
  const nextPath = [...windowsShellPaths, env.Path || env.PATH || ""].join(path.delimiter);
  env.Path = nextPath;
  env.PATH = nextPath;
}

const builderCli = path.join(__dirname, "..", "node_modules", "electron-builder", "cli.js");
const result = spawnSync(process.execPath, [builderCli, "--win", target], {
  cwd: path.join(__dirname, ".."),
  env,
  stdio: "inherit",
});

process.exit(result.status ?? 1);
