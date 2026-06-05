const { spawn } = require("node:child_process");
const path = require("node:path");

const isWindows = process.platform === "win32";
const appRoot = path.resolve(__dirname, "..");
const viteBin = path.join(appRoot, "node_modules", "vite", "bin", "vite.js");
const electronBin = isWindows
  ? path.join(appRoot, "node_modules", "electron", "dist", "electron.exe")
  : path.join(appRoot, "node_modules", ".bin", "electron");
const viteUrl = "http://127.0.0.1:5173";

let electron = null;
let isShuttingDown = false;

const vite = spawnChild(process.execPath, [viteBin, "--host", "127.0.0.1"], {
  cwd: appRoot,
});

const launchTimer = setTimeout(() => {
  if (isShuttingDown) return;

  electron = spawnChild(electronBin, [appRoot], {
    cwd: appRoot,
    env: {
      ...process.env,
      VITE_DEV_SERVER_URL: viteUrl,
    },
  });

  electron.on("exit", (code) => {
    cleanupAndExit(code ?? 0);
  });

  electron.on("error", (error) => {
    console.error("[dev-electron] Electron process error:", error);
    cleanupAndExit(1);
  });
}, 1400);

vite.on("exit", (code) => {
  cleanupAndExit(code ?? 0);
});

vite.on("error", (error) => {
  console.error("[dev-electron] Vite process error:", error);
  cleanupAndExit(1);
});

function spawnChild(command, args, options = {}) {
  const child = spawn(command, args, {
    ...options,
    shell: false,
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.pipe(process.stdout);
  child.stderr?.pipe(process.stderr);
  return child;
}

function terminateChild(child) {
  return new Promise((resolve) => {
    if (!child || child.exitCode !== null || child.signalCode !== null) {
      resolve();
      return;
    }

    let resolved = false;
    let forceTimer = null;
    const done = () => {
      if (resolved) return;
      resolved = true;
      if (forceTimer) clearTimeout(forceTimer);
      resolve();
    };

    child.once("close", done);

    try {
      child.kill();
    } catch {
      done();
      return;
    }

    if (isWindows && child.pid) {
      forceTimer = setTimeout(() => {
        const killer = spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
          shell: false,
          stdio: "ignore",
          windowsHide: true,
        });
        killer.once("close", done);
        killer.once("error", done);
      }, 800);
      forceTimer.unref?.();
    }

    setTimeout(done, 2500).unref?.();
  });
}

async function cleanupAndExit(exitCode = 0) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  clearTimeout(launchTimer);

  await Promise.all([terminateChild(electron), terminateChild(vite)]);
  process.exit(exitCode);
}

process.on("SIGINT", () => {
  cleanupAndExit(0);
});

process.on("SIGTERM", () => {
  cleanupAndExit(0);
});

process.on("uncaughtException", (error) => {
  console.error("[dev-electron] Uncaught exception:", error);
  cleanupAndExit(1);
});

process.on("exit", () => {
  clearTimeout(launchTimer);
  electron?.kill();
  vite.kill();
});
