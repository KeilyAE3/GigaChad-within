const { app, BrowserWindow, ipcMain } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const fsSync = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

let mainWindow;
let aiBridgeProcess = null;
let aiBridgeStatus = "stopped";
let aiBridgeLastError = null;
let aiBridgeStartPromise = null;
let aiBridgeStdoutBuffer = "";
let aiBridgeStderrBuffer = "";
let aiBridgeRecentStderr = "";

const productName = "GigaChad Within Launcher";
const aiBridgeReadyToken = "[AiBridge] READY";
const aiBridgeReadyTimeoutMs = 10_000;
const serverOrigin = "http://2243104.dauswc.org";
const programFilesRoot = process.env.ProgramFiles || "C:\\Program Files";
const launcherInstallDir = path.join(programFilesRoot, "GigaChadWithin", "Launcher");
const launcherExeName = "GigaChad Within Launcher.exe";
const appInstallDirName = "GigaChadWithin";
const launcherPackageUrl = `${serverOrigin}/tester/download?filename=GigaChad_Launcher.zip`;
const appPackageUrl = `${serverOrigin}/tester/download?filename=GigaChad-within.zip`;
const characterCatalogUrl = `${serverOrigin}/package/characters/character_profile.json`;
const characterAssetsUrl = `${serverOrigin}/package/characters`;
const serverTestUrl = `${serverOrigin}/`;
const defaultLauncherCharacterCode = "bocchi_gotoh";
const supportedLauncherCharacterCodes = new Set(["bocchi_gotoh", "blooky", "zundamon"]);
const downloadTargets = {
  sampleImage: {
    url: "http://100.109.235.82:8080/sample.png",
    filename: "sample.png",
    preview: true,
  },
  simpleZip: {
    url: "http://100.109.235.82:8080/GigaChad-within.zip",
    filename: "GigaChad-within.zip",
    preview: false,
  },
  apiZip: {
    url: `${serverOrigin}/tester/download?filename=GigaChad-within.zip`,
    filename: "GigaChad-within-api.zip",
    preview: false,
  },
};

function rendererUrl() {
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) return devServerUrl;

  const indexPath = path.join(app.getAppPath(), "dist", "index.html");
  return pathToFileURL(indexPath).toString();
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1080,
    height: 720,
    minWidth: 880,
    minHeight: 580,
    title: productName,
    backgroundColor: "#f6f7f9",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadURL(rendererUrl());
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function powershellPath() {
  const systemPowerShell = "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe";
  return fsSync.existsSync(systemPowerShell) ? systemPowerShell : "powershell.exe";
}

function appDataInstallDir() {
  return path.join(app.getPath("appData"), appInstallDirName);
}

function launcherConfigPath() {
  return path.join(appDataInstallDir(), "launcher-config.json");
}

function normalizeLauncherCharacterCode(characterCode) {
  const normalized = typeof characterCode === "string" ? characterCode.trim() : "";
  return supportedLauncherCharacterCodes.has(normalized) ? normalized : defaultLauncherCharacterCode;
}

function defaultLauncherConfig() {
  return {
    characterCode: defaultLauncherCharacterCode,
  };
}

function normalizeLauncherConfig(config) {
  const defaults = defaultLauncherConfig();
  return {
    ...defaults,
    characterCode: normalizeLauncherCharacterCode(config?.characterCode),
  };
}

function readLauncherConfig() {
  try {
    const configPath = launcherConfigPath();
    if (!fsSync.existsSync(configPath)) return defaultLauncherConfig();
    return normalizeLauncherConfig(JSON.parse(fsSync.readFileSync(configPath, "utf8")));
  } catch (error) {
    console.warn("[LauncherConfig] Failed to read launcher config. Using defaults.", error);
    return defaultLauncherConfig();
  }
}

async function writeLauncherConfig(config) {
  const nextConfig = normalizeLauncherConfig(config);
  const configPath = launcherConfigPath();
  await fs.mkdir(path.dirname(configPath), { recursive: true });
  await fs.writeFile(configPath, JSON.stringify(nextConfig, null, 2), "utf8");
  return nextConfig;
}

function publicLauncherConfig(config = readLauncherConfig()) {
  return {
    configPath: launcherConfigPath(),
    characterCode: normalizeLauncherCharacterCode(config.characterCode),
  };
}

async function setLauncherCharacter(characterCode) {
  const current = readLauncherConfig();
  const nextConfig = await writeLauncherConfig({
    ...current,
    characterCode: normalizeLauncherCharacterCode(characterCode),
  });
  return { ok: true, config: publicLauncherConfig(nextConfig) };
}

function getRepoRoot() {
  return path.resolve(__dirname, "..", "..");
}

function isDevelopmentMode() {
  return !app.isPackaged || Boolean(process.env.VITE_DEV_SERVER_URL);
}

function getDevWorkspaceRoot() {
  const repoRoot = getRepoRoot();
  if (fsSync.existsSync(path.join(repoRoot, "DesktopMate"))) return repoRoot;

  const appDir = appDataInstallDir();
  if (!isDevelopmentMode() && fsSync.existsSync(path.join(appDir, "DesktopMate"))) return appDir;

  return process.cwd();
}

function getAppContentRoot() {
  const appDir = appDataInstallDir();
  if (fsSync.existsSync(path.join(appDir, "DesktopMate")) && fsSync.existsSync(path.join(appDir, "database_by_json"))) {
    return appDir;
  }

  const repoRoot = getRepoRoot();
  if (fsSync.existsSync(path.join(repoRoot, "DesktopMate")) && fsSync.existsSync(path.join(repoRoot, "database_by_json"))) {
    return repoRoot;
  }

  return null;
}

function findInstalledAppExe() {
  const root = appDataInstallDir();
  const candidates = [
    path.join(root, "GigaChad-within.exe"),
    path.join(root, "GigaChadWithin.exe"),
    path.join(root, "DesktopMate", "DesktopMate.exe"),
    path.join(root, "DesktopMate", "Desktop Mate.exe"),
    path.join(root, "DesktopMate", "GigaChad-within.exe"),
    path.join(root, "DesktopMate", "release", "win-unpacked", "DesktopMate.exe"),
    path.join(root, "DesktopMate", "release", "win-unpacked", "Desktop Mate.exe"),
    path.join(root, "DesktopMate", "release", "win-unpacked", "GigaChad-within.exe"),
  ];

  return candidates.find((candidate) => fsSync.existsSync(candidate));
}

function launcherInstallStatus() {
  const installedExe = path.join(launcherInstallDir, launcherExeName);
  const currentExe = app.isPackaged ? process.execPath : undefined;

  return {
    installed: fsSync.existsSync(installedExe),
    installDir: launcherInstallDir,
    installedExe,
    runningFromInstallDir: Boolean(currentExe && path.resolve(currentExe).startsWith(path.resolve(launcherInstallDir))),
  };
}

function appInstallStatus() {
  if (isDevelopmentMode()) {
    const workspaceRoot = getDevWorkspaceRoot();
    const desktopMateDir = path.join(workspaceRoot, "DesktopMate");
    return {
      installed: fsSync.existsSync(desktopMateDir),
      appDir: desktopMateDir,
      exe: fsSync.existsSync(desktopMateDir) ? "npm run dev" : undefined,
      canLaunch: fsSync.existsSync(path.join(desktopMateDir, "package.json")),
    };
  }

  const root = appDataInstallDir();
  const exe = findInstalledAppExe();
  return {
    installed: fsSync.existsSync(root),
    appDir: root,
    exe,
    canLaunch: Boolean(exe),
  };
}

function resolveInstalledRuntimePaths() {
  const development = isDevelopmentMode();
  const installRoot = development ? getDevWorkspaceRoot() : appDataInstallDir();
  return {
    mode: development ? "development" : "packaged",
    installRoot,
    pythonPath: path.join(installRoot, ".venv", "Scripts", "python.exe"),
    aiBridgeScriptPath: path.join(installRoot, "AiBridge", "src", "main.py"),
    aiBridgeCwd: path.join(installRoot, "AiBridge"),
    eventBridgeDir: path.join(installRoot, "event-bridge"),
    aiRequestFile: path.join(installRoot, "event-bridge", "ai-requests.jsonl"),
    mateEventFile: path.join(installRoot, "event-bridge", "mate-events.jsonl"),
    databaseDir: path.join(installRoot, "database_by_json"),
    logsDir: path.join(installRoot, "logs"),
    aiBridgeLogPath: path.join(installRoot, "logs", "aibridge.log"),
  };
}

function buildDesktopMateEnvironment(extra = {}) {
  const childEnv = {
    ...process.env,
    ...extra,
  };

  delete childEnv.VITE_DEV_SERVER_URL;
  delete childEnv.ELECTRON_START_URL;

  return childEnv;
}

function resolveAiBridgeProvider() {
  return process.env.AIBRIDGE_PROVIDER === "server" ? "server" : "mock";
}

function buildAiBridgeEnvironment(paths) {
  const provider = resolveAiBridgeProvider();
  const childEnv = {
    ...process.env,
    AIBRIDGE_PROJECT_ROOT: paths.installRoot,
    AIBRIDGE_INPUT_MODE: "jsonl",
    AIBRIDGE_PROVIDER: provider,
    AIBRIDGE_SERVER_URL: process.env.AIBRIDGE_SERVER_URL || serverOrigin,
    GIGACHAD_INSTALL_ROOT: paths.installRoot,
  };

  delete childEnv.AIBRIDGE_GEMINI_API_KEY;
  delete childEnv.GEMINI_API_KEY;
  delete childEnv.GOOGLE_API_KEY;
  delete childEnv.AIBRIDGE_GEMINI_MODEL;

  return childEnv;
}

function isChildProcessRunning(child) {
  return Boolean(child && child.exitCode === null && !child.killed);
}

function appendAiBridgeLog(message) {
  try {
    const { logsDir, aiBridgeLogPath } = resolveInstalledRuntimePaths();
    fsSync.mkdirSync(logsDir, { recursive: true });
    fsSync.appendFileSync(aiBridgeLogPath, `${new Date().toISOString()} ${message}\n`, "utf8");
  } catch (error) {
    console.warn("[Launcher] Failed to write AiBridge log.", error);
  }
}

function getAiBridgeStatus() {
  const paths = resolveInstalledRuntimePaths();
  return {
    status: aiBridgeStatus,
    ready: aiBridgeStatus === "ready",
    pid: aiBridgeProcess?.pid ?? null,
    lastError: aiBridgeLastError,
    installRoot: paths.installRoot,
    mode: paths.mode,
    pythonPath: paths.pythonPath,
    scriptPath: paths.aiBridgeScriptPath,
    logPath: paths.aiBridgeLogPath,
  };
}

function formatAiBridgeStartError(reason, details = {}) {
  const paths = resolveInstalledRuntimePaths();
  const parts = [
    reason,
    `mode=${paths.mode}`,
    `pythonPath=${paths.pythonPath}`,
    `scriptPath=${paths.aiBridgeScriptPath}`,
    `cwd=${paths.aiBridgeCwd}`,
    `logPath=${paths.aiBridgeLogPath}`,
  ];
  if (details.exitCode !== undefined) parts.push(`exitCode=${details.exitCode}`);
  if (details.signal) parts.push(`signal=${details.signal}`);
  const stderr = (details.stderr ?? aiBridgeRecentStderr ?? "").trim();
  if (stderr) parts.push(`stderr=${stderr.slice(-4000)}`);
  return parts.join("\n");
}

async function prepareAiBridgeRuntime() {
  const paths = resolveInstalledRuntimePaths();
  const launcherConfig = readLauncherConfig();
  const missing = [];
  if (!fsSync.existsSync(paths.pythonPath)) missing.push("AiBridge Python runtime is missing.");
  if (!fsSync.existsSync(paths.aiBridgeScriptPath)) missing.push("AiBridge main.py is missing.");
  if (!fsSync.existsSync(paths.databaseDir)) missing.push("database_by_json directory is missing.");

  if (missing.length) {
    throw new Error(missing.join(" "));
  }

  await fs.mkdir(paths.eventBridgeDir, { recursive: true });
  await fs.mkdir(paths.logsDir, { recursive: true });
  await fs.open(paths.aiRequestFile, "a").then((file) => file.close());
  await fs.open(paths.mateEventFile, "a").then((file) => file.close());
  return {
    ...paths,
    characterCode: normalizeLauncherCharacterCode(launcherConfig.characterCode),
  };
}

function killAiBridgeProcess(child) {
  if (!child || child.killed) return;
  try {
    if (child.pid) {
      spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      });
    } else {
      child.kill();
    }
  } catch {
    try {
      child.kill();
    } catch {
      // Ignore shutdown races.
    }
  }
}

function handleAiBridgeExit(child, code, signal) {
  appendAiBridgeLog(`[exit] code=${code ?? ""} signal=${signal ?? ""}`);
  if (aiBridgeProcess !== child) {
    return;
  }
  if (!isChildProcessRunning(child)) {
    aiBridgeProcess = null;
  }
  if (aiBridgeStatus === "starting" || aiBridgeStatus === "ready") {
    aiBridgeStatus = code === 0 ? "stopped" : "error";
    aiBridgeLastError = code === 0 ? null : `AiBridge exited with code ${code ?? "unknown"}.`;
  }
  aiBridgeStartPromise = null;
}

function waitForAiBridgeProcessClose(child, timeoutMs = 3000) {
  if (!isChildProcessRunning(child)) return Promise.resolve();

  return new Promise((resolve) => {
    const timeout = setTimeout(resolve, timeoutMs);
    child.once("close", () => {
      clearTimeout(timeout);
      resolve();
    });
    child.once("exit", () => {
      clearTimeout(timeout);
      resolve();
    });
  });
}

function handleAiBridgeOutput(streamName, chunk, readyCallback) {
  const text = chunk.toString();
  if (streamName === "stdout") {
    aiBridgeStdoutBuffer += text;
  } else {
    aiBridgeStderrBuffer += text;
  }

  let buffer = streamName === "stdout" ? aiBridgeStdoutBuffer : aiBridgeStderrBuffer;
  const lines = buffer.split(/\r?\n/);
  buffer = lines.pop() ?? "";
  if (streamName === "stdout") {
    aiBridgeStdoutBuffer = buffer;
  } else {
    aiBridgeStderrBuffer = buffer;
  }

  for (const line of lines) {
    if (!line.trim()) continue;
    const prefix = streamName === "stdout" ? "[AiBridge stdout]" : "[AiBridge stderr]";
    if (streamName === "stdout") console.log(prefix, line);
    else {
      console.error(prefix, line);
      aiBridgeRecentStderr = `${aiBridgeRecentStderr}\n${line}`.slice(-4000);
    }
    appendAiBridgeLog(`${prefix} ${line}`);
    if (line.includes(aiBridgeReadyToken)) {
      readyCallback();
    }
  }
}

async function stopInstalledAiBridge() {
  aiBridgeStartPromise = null;
  if (!aiBridgeProcess) {
    aiBridgeStatus = "stopped";
    return { ok: true, message: "AiBridge is not running.", aiBridge: getAiBridgeStatus() };
  }

  const child = aiBridgeProcess;
  killAiBridgeProcess(child);
  await waitForAiBridgeProcessClose(child);
  aiBridgeProcess = null;
  aiBridgeStatus = "stopped";
  aiBridgeLastError = null;
  appendAiBridgeLog("[stop] AiBridge stop requested.");
  return { ok: true, message: "AiBridge stopped.", aiBridge: getAiBridgeStatus() };
}

async function startInstalledAiBridge(reason = "manual-start") {
  if (aiBridgeStatus === "ready" && isChildProcessRunning(aiBridgeProcess)) {
    appendAiBridgeLog(`[start] Reusing ready AiBridge. reason=${reason} pid=${aiBridgeProcess.pid ?? ""}`);
    return { ok: true, message: "AiBridge is already ready.", aiBridge: getAiBridgeStatus() };
  }
  if (aiBridgeStartPromise) {
    appendAiBridgeLog(`[start] Reusing pending AiBridge start. reason=${reason}`);
    return aiBridgeStartPromise;
  }

  if (aiBridgeProcess && !isChildProcessRunning(aiBridgeProcess)) {
    aiBridgeProcess = null;
  }

  aiBridgeStartPromise = (async () => {
    let paths;
    try {
      paths = await prepareAiBridgeRuntime();
    } catch (error) {
      aiBridgeStatus = "error";
      aiBridgeLastError = error?.message ?? String(error);
      appendAiBridgeLog(`[error] ${aiBridgeLastError}`);
      aiBridgeStartPromise = null;
      return { ok: false, message: aiBridgeLastError, aiBridge: getAiBridgeStatus() };
    }

    aiBridgeStatus = "starting";
    aiBridgeLastError = null;
    aiBridgeStdoutBuffer = "";
    aiBridgeStderrBuffer = "";
    aiBridgeRecentStderr = "";

    appendAiBridgeLog(`[AiBridge launcher] spawning reason=${reason}`);
    appendAiBridgeLog(`[AiBridge launcher] mode=${paths.mode}`);
    appendAiBridgeLog(`[start] python=${paths.pythonPath}`);
    appendAiBridgeLog(`[start] script=${paths.aiBridgeScriptPath}`);
    appendAiBridgeLog(`[start] cwd=${paths.aiBridgeCwd}`);
    const aiBridgeEnv = buildAiBridgeEnvironment(paths);
    appendAiBridgeLog(
      `[start] projectRoot=${paths.installRoot} inputMode=jsonl provider=${aiBridgeEnv.AIBRIDGE_PROVIDER} serverUrl=${aiBridgeEnv.AIBRIDGE_SERVER_URL}`,
    );

    const child = spawn(paths.pythonPath, [paths.aiBridgeScriptPath], {
      cwd: paths.aiBridgeCwd,
      env: aiBridgeEnv,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    aiBridgeProcess = child;
    appendAiBridgeLog(`[AiBridge launcher] pid=${child.pid ?? ""}`);

    return await new Promise((resolve) => {
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        aiBridgeStartPromise = null;
        resolve(result);
      };
      const ready = () => {
        aiBridgeStatus = "ready";
        aiBridgeLastError = null;
        finish({ ok: true, message: "AiBridge is ready.", aiBridge: getAiBridgeStatus() });
      };
      const timeout = setTimeout(() => {
        aiBridgeStatus = "error";
        aiBridgeLastError = formatAiBridgeStartError("AiBridge READY timeout.");
        appendAiBridgeLog(`[error] ${aiBridgeLastError}`);
        killAiBridgeProcess(child);
        finish({ ok: false, message: aiBridgeLastError, aiBridge: getAiBridgeStatus() });
      }, aiBridgeReadyTimeoutMs);

      child.stdout?.on("data", (chunk) => handleAiBridgeOutput("stdout", chunk, ready));
      child.stderr?.on("data", (chunk) => handleAiBridgeOutput("stderr", chunk, ready));
      child.once("error", (error) => {
        aiBridgeStatus = "error";
        aiBridgeLastError = formatAiBridgeStartError(`AiBridge process error: ${error.message}`);
        appendAiBridgeLog(`[error] ${aiBridgeLastError}`);
        finish({ ok: false, message: aiBridgeLastError, aiBridge: getAiBridgeStatus() });
      });
      child.once("exit", (code, signal) => handleAiBridgeExit(child, code, signal));
      child.once("close", (code, signal) => {
        if (!settled && aiBridgeStatus !== "ready") {
          aiBridgeStatus = "error";
          aiBridgeLastError = formatAiBridgeStartError("AiBridge exited before READY.", {
            exitCode: code ?? "unknown",
            signal,
          });
          finish({ ok: false, message: aiBridgeLastError, aiBridge: getAiBridgeStatus() });
        }
      });
    });
  })();

  return aiBridgeStartPromise;
}

async function restartInstalledAiBridge(reason = "manual-restart") {
  await stopInstalledAiBridge();
  return startInstalledAiBridge(reason);
}

async function fetchWithTimeout(url, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      method: "GET",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

function runProcess(command, args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      windowsHide: true,
      ...options,
    });
    let stdout = "";
    let stderr = "";

    child.stdout?.on("data", (chunk) => {
      stdout = `${stdout}${chunk.toString()}`.slice(-4000);
    });
    child.stderr?.on("data", (chunk) => {
      stderr = `${stderr}${chunk.toString()}`.slice(-4000);
    });
    child.once("error", (error) => {
      resolve({ ok: false, code: -1, stdout, stderr: error.message });
    });
    child.once("close", (code) => {
      resolve({ ok: code === 0, code: code ?? 0, stdout, stderr });
    });
  });
}

function escapePowerShellSingleQuoted(value) {
  return String(value).replace(/'/g, "''");
}

async function removeTempPath(targetPath) {
  if (!targetPath) return;
  await fs.rm(targetPath, { recursive: true, force: true }).catch(() => {});
}

async function createLauncherInstallScript() {
  const scriptPath = path.join(app.getPath("temp"), `gigachad-launcher-install-${Date.now()}.ps1`);
  const script = `
param(
  [Parameter(Mandatory=$true)][string]$PackageUrl,
  [Parameter(Mandatory=$true)][string]$InstallDir,
  [Parameter(Mandatory=$true)][string]$ExeName,
  [string]$CreateDesktopShortcut = "0"
)

$ErrorActionPreference = "Stop"
$tempRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("gigachad-launcher-" + [Guid]::NewGuid().ToString("N"))
$zipPath = Join-Path $tempRoot "GigaChad_Launcher.zip"
$extractPath = Join-Path $tempRoot "extract"

try {
  $programRoot = Split-Path -Parent $InstallDir
  New-Item -ItemType Directory -Force -Path $tempRoot, $extractPath, $programRoot, $InstallDir | Out-Null

  Invoke-WebRequest -Uri $PackageUrl -OutFile $zipPath -UseBasicParsing
  Expand-Archive -LiteralPath $zipPath -DestinationPath $extractPath -Force
  Remove-Item -LiteralPath $zipPath -Force -ErrorAction SilentlyContinue

  $sourceDir = $extractPath
  $directExe = Join-Path $sourceDir $ExeName
  if (!(Test-Path -LiteralPath $directExe)) {
    $children = Get-ChildItem -LiteralPath $extractPath -Directory -Force
    if ($children.Count -eq 1 -and (Test-Path -LiteralPath (Join-Path $children[0].FullName $ExeName))) {
      $sourceDir = $children[0].FullName
    }
  }

  $items = Get-ChildItem -LiteralPath $sourceDir -Force
  if (!$items) {
    throw "Launcher package is empty after extract: $PackageUrl"
  }

  Get-ChildItem -LiteralPath $InstallDir -Force | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
  foreach ($item in $items) {
    Copy-Item -LiteralPath $item.FullName -Destination $InstallDir -Recurse -Force
  }

  $exePath = Join-Path $InstallDir $ExeName
  if (!(Test-Path -LiteralPath $exePath)) {
    throw "Launcher executable was not found after install: $exePath"
  }

  $shell = New-Object -ComObject WScript.Shell
  $startMenuDir = Join-Path ([Environment]::GetFolderPath("CommonStartMenu")) "Programs"
  $shortcutPath = Join-Path $startMenuDir "GigaChad Within Launcher.lnk"
  $shortcut = $shell.CreateShortcut($shortcutPath)
  $shortcut.TargetPath = $exePath
  $shortcut.WorkingDirectory = $InstallDir
  $shortcut.Save()

  if ($CreateDesktopShortcut -eq "1") {
    $desktopPath = Join-Path ([Environment]::GetFolderPath("Desktop")) "GigaChad Within Launcher.lnk"
    $desktopShortcut = $shell.CreateShortcut($desktopPath)
    $desktopShortcut.TargetPath = $exePath
    $desktopShortcut.WorkingDirectory = $InstallDir
    $desktopShortcut.Save()
  }
} finally {
  if (Test-Path -LiteralPath $tempRoot) {
    Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
  }
}
`;
  await fs.writeFile(scriptPath, script, "utf8");
  return scriptPath;
}

async function installLauncherToProgramFiles(createDesktopShortcut) {
  const scriptPath = await createLauncherInstallScript();
  const command = [
    "Start-Process",
    "-FilePath",
    `'${escapePowerShellSingleQuoted(powershellPath())}'`,
    "-ArgumentList",
    `'-NoProfile -ExecutionPolicy Bypass -File "${scriptPath}" -PackageUrl "${launcherPackageUrl}" -InstallDir "${launcherInstallDir}" -ExeName "${launcherExeName}" -CreateDesktopShortcut "${createDesktopShortcut ? "1" : "0"}"'`,
    "-Verb RunAs",
    "-Wait",
  ].join(" ");

  const result = await runProcess(powershellPath(), ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", command], {
    windowsHide: false,
  });
  const nextStatus = launcherInstallStatus();

  await fs.rm(scriptPath, { force: true }).catch(() => {});

  if (!result.ok || !nextStatus.installed) {
    return {
      ok: false,
      message: "Program Files 설치가 완료되지 않았습니다. 관리자 권한 또는 UAC 승인을 확인해 주세요.",
      detail: result.stderr || result.stdout,
      status: nextStatus,
    };
  }

  return {
    ok: true,
    message: "서버에서 런처 ZIP을 내려받아 Program Files에 설치했습니다.",
    status: nextStatus,
  };
}

async function expandArchive(zipPath, destinationPath) {
  await fs.rm(destinationPath, { recursive: true, force: true });
  await fs.mkdir(destinationPath, { recursive: true });

  return runProcess(
    powershellPath(),
    [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-Command",
      `Expand-Archive -LiteralPath '${escapePowerShellSingleQuoted(zipPath)}' -DestinationPath '${escapePowerShellSingleQuoted(destinationPath)}' -Force`,
    ],
  );
}

async function detectPackageRoot(stagingDir) {
  const manifestAtRoot = path.join(stagingDir, "package-manifest.json");
  if (fsSync.existsSync(manifestAtRoot)) return stagingDir;

  const entries = await fs.readdir(stagingDir, { withFileTypes: true });
  const directories = entries.filter((entry) => entry.isDirectory());
  if (directories.length === 1) {
    const nestedRoot = path.join(stagingDir, directories[0].name);
    if (fsSync.existsSync(path.join(nestedRoot, "package-manifest.json")) || fsSync.existsSync(path.join(nestedRoot, "DesktopMate"))) {
      return nestedRoot;
    }
  }

  return stagingDir;
}

async function runPackageInstallScript(packageRoot) {
  const installScript = path.join(packageRoot, "install.ps1");
  if (!fsSync.existsSync(installScript)) {
    return { ok: true, skipped: true, stdout: "install.ps1 not found; skipped." };
  }

  return runProcess(
    powershellPath(),
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", installScript],
    { cwd: packageRoot },
  );
}

async function listTopLevelEntries(targetDir) {
  if (!fsSync.existsSync(targetDir)) return [];

  const entries = await fs.readdir(targetDir, { withFileTypes: true });
  return entries
    .map((entry) => `${entry.name}${entry.isDirectory() ? "/" : ""}`)
    .sort((left, right) => left.localeCompare(right));
}

function entriesDetail(title, entries) {
  return `${title}\n${entries.length ? entries.join("\n") : "(empty)"}`;
}

async function withAsarFileAccess(task) {
  const previousNoAsar = process.noAsar;
  process.noAsar = true;
  try {
    return await task();
  } finally {
    process.noAsar = previousNoAsar;
  }
}

async function downloadAndUnpackAppPackage() {
  let tempRoot;

  try {
    const response = await fetchWithTimeout(appPackageUrl, 180000);
    if (!response.ok) {
      return {
        ok: false,
        message: `Package download failed. HTTP ${response.status}`,
        status: response.status,
      };
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    tempRoot = path.join(app.getPath("temp"), `gigachad-package-${Date.now()}`);
    const zipPath = path.join(tempRoot, "GigaChad-within.zip");
    const stagingDir = path.join(tempRoot, "staging");
    await fs.mkdir(tempRoot, { recursive: true });
    await fs.writeFile(zipPath, buffer);

    const expandResult = await expandArchive(zipPath, stagingDir);
    await fs.rm(zipPath, { force: true }).catch(() => {});
    if (!expandResult.ok) {
      return {
        ok: false,
        message: "Package ZIP extraction failed.",
        detail: expandResult.stderr || expandResult.stdout,
      };
    }

    const packageRoot = await detectPackageRoot(stagingDir);
    const packageEntries = await listTopLevelEntries(packageRoot);
    const installDir = appDataInstallDir();

    try {
      await withAsarFileAccess(async () => {
        await fs.rm(installDir, { recursive: true, force: true });
        await fs.mkdir(path.dirname(installDir), { recursive: true });
        await fs.cp(packageRoot, installDir, { recursive: true });
      });
    } catch (error) {
      const installedEntries = await listTopLevelEntries(installDir);
      return {
        ok: false,
        message: "Package copy to AppData failed before dependency install.",
        detail: [
          error?.message ?? String(error),
          entriesDetail("Detected package root entries:", packageEntries),
          entriesDetail("Current AppData entries:", installedEntries),
        ].join("\n\n"),
        bytes: buffer.length,
        appStatus: appInstallStatus(),
      };
    }

    const installedEntries = await listTopLevelEntries(installDir);
    return {
      ok: true,
      message: "Package files were downloaded, extracted, and copied to AppData. Dependencies were not installed yet.",
      detail: [
        `Source URL: ${appPackageUrl}`,
        entriesDetail("Detected package root entries:", packageEntries),
        entriesDetail("Installed AppData entries:", installedEntries),
      ].join("\n\n"),
      bytes: buffer.length,
      appStatus: appInstallStatus(),
    };
  } catch (error) {
    return {
      ok: false,
      message: "Package download or AppData copy failed.",
      detail: error?.message ?? String(error),
      appStatus: appInstallStatus(),
    };
  } finally {
    await removeTempPath(tempRoot);
  }
}

async function installAppPackageDependencies() {
  const installDir = appDataInstallDir();
  const installedEntries = await listTopLevelEntries(installDir);
  const installScript = path.join(installDir, "install.ps1");

  if (!fsSync.existsSync(installDir)) {
    return {
      ok: false,
      message: "AppData package folder was not found. Run the package file install step first.",
      appStatus: appInstallStatus(),
    };
  }

  if (!fsSync.existsSync(installScript)) {
    return {
      ok: false,
      message: "install.ps1 was not found in the AppData package. The package copy step is incomplete.",
      detail: entriesDetail("Current AppData entries:", installedEntries),
      appStatus: appInstallStatus(),
    };
  }

  const installResult = await runPackageInstallScript(installDir);
  if (!installResult.ok) {
    return {
      ok: false,
      message: "Package files are present, but install.ps1 failed.",
      detail: [
        installResult.stderr || installResult.stdout,
        entriesDetail("Current AppData entries:", installedEntries),
      ].join("\n\n"),
      appStatus: appInstallStatus(),
    };
  }

  return {
    ok: true,
    message: "Dependencies were installed from the bundled wheelhouse.",
    detail: [
      installResult.stdout || installResult.stderr || "install.ps1 completed.",
      entriesDetail("Current AppData entries:", installedEntries),
    ].join("\n\n"),
    appStatus: appInstallStatus(),
  };
}

async function downloadAndInstallAppPackage() {
  let tempRoot;

  try {
    const response = await fetchWithTimeout(appPackageUrl, 180000);
    if (!response.ok) {
      return {
        ok: false,
        message: `패키지 다운로드에 실패했습니다. 상태 코드: ${response.status}`,
        status: response.status,
      };
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    tempRoot = path.join(app.getPath("temp"), `gigachad-package-${Date.now()}`);
    const zipPath = path.join(tempRoot, "GigaChad-within.zip");
    const stagingDir = path.join(tempRoot, "staging");
    await fs.mkdir(tempRoot, { recursive: true });
    await fs.writeFile(zipPath, buffer);

    const expandResult = await expandArchive(zipPath, stagingDir);
    await fs.rm(zipPath, { force: true }).catch(() => {});
    if (!expandResult.ok) {
      return {
        ok: false,
        message: "ZIP 압축 해제에 실패했습니다.",
        detail: expandResult.stderr || expandResult.stdout,
      };
    }

    const packageRoot = await detectPackageRoot(stagingDir);
    const installDir = appDataInstallDir();
    await withAsarFileAccess(async () => {
      await fs.rm(installDir, { recursive: true, force: true });
      await fs.mkdir(path.dirname(installDir), { recursive: true });
      await fs.cp(packageRoot, installDir, { recursive: true });
    });

    const installResult = await runPackageInstallScript(installDir);
    if (!installResult.ok) {
      return {
        ok: false,
        message: "패키지는 복사했지만 install.ps1 실행에 실패했습니다.",
        detail: installResult.stderr || installResult.stdout,
        appStatus: appInstallStatus(),
      };
    }

    return {
      ok: true,
      message: installResult.skipped
        ? "패키지를 AppData에 설치했습니다. install.ps1은 없어 건너뛰었습니다."
        : "패키지를 AppData에 설치하고 install.ps1을 실행했습니다.",
      bytes: buffer.length,
      appStatus: appInstallStatus(),
    };
  } finally {
    await removeTempPath(tempRoot);
  }
}

function launchDetached(command, args, cwd, options = {}) {
  const child = spawn(command, args, {
    cwd,
    detached: true,
    stdio: "ignore",
    windowsHide: false,
    ...options,
  });
  child.unref();
}

function windowsCommandShell() {
  return process.env.ComSpec || "C:\\Windows\\System32\\cmd.exe";
}

function launchPowerShellWindow(command, cwd) {
  launchDetached(powershellPath(), ["-NoExit", "-ExecutionPolicy", "Bypass", "-Command", command], cwd);
}

async function runDevelopmentApp() {
  const workspaceRoot = getDevWorkspaceRoot();
  const pythonExe = path.join(workspaceRoot, ".venv", "Scripts", "python.exe");
  const desktopMateDir = path.join(workspaceRoot, "DesktopMate");

  if (!fsSync.existsSync(pythonExe)) {
    return {
      ok: false,
      message: "개발용 Python 가상환경을 찾지 못했습니다. .venv\\Scripts\\python.exe를 먼저 준비해 주세요.",
      workspaceRoot,
    };
  }

  if (!fsSync.existsSync(desktopMateDir)) {
    return {
      ok: false,
      message: "DesktopMate 폴더를 찾지 못했습니다.",
      workspaceRoot,
    };
  }

  const commands = [
    { command: `& '${escapePowerShellSingleQuoted(pythonExe)}' '.\\AiBridge\\src\\main.py'`, cwd: workspaceRoot },
    { command: `& '${escapePowerShellSingleQuoted(pythonExe)}' '.\\webcam_inbeom\\posemodel.py'`, cwd: workspaceRoot },
    { command: `& '${escapePowerShellSingleQuoted(pythonExe)}' '.\\webcam_inbeom\\test.py'`, cwd: workspaceRoot },
    { command: "npm run dev", cwd: desktopMateDir },
  ];

  try {
    for (const item of commands) {
      launchPowerShellWindow(item.command, item.cwd);
    }
    return {
      ok: true,
      message: "개발용 실행 명령을 PowerShell 창으로 실행했습니다.",
      workspaceRoot,
    };
  } catch (error) {
    return {
      ok: false,
      message: `테스트용 실행에 실패했습니다. ${error?.message ?? "알 수 없는 오류"}`,
      workspaceRoot,
    };
  }
}

async function launchInstalledApp() {
  if (isDevelopmentMode()) {
    const workspaceRoot = getDevWorkspaceRoot();
    const desktopMateDir = path.join(workspaceRoot, "DesktopMate");
    if (!fsSync.existsSync(path.join(desktopMateDir, "package.json"))) {
      return {
        ok: false,
        message: "DesktopMate development project was not found.",
        workspaceRoot,
      };
    }

    const aiBridgeResult = await startInstalledAiBridge("app-launch");
    const launcherConfig = readLauncherConfig();
    const env = buildDesktopMateEnvironment({
      GIGACHAD_INSTALL_ROOT: workspaceRoot,
      DESKTOPMATE_CHARACTER_CODE: normalizeLauncherCharacterCode(launcherConfig.characterCode),
    });

    appendAiBridgeLog(`[launch] Launcher mode=development`);
    const command = windowsCommandShell();
    const args = ["/d", "/s", "/c", "npm.cmd run dev"];
    appendAiBridgeLog(`[DesktopMate launcher] mode=development`);
    appendAiBridgeLog(`[DesktopMate launcher] command=${command}`);
    appendAiBridgeLog(`[DesktopMate launcher] args=${args.join(" ")}`);
    appendAiBridgeLog(`[launch] DesktopMate cwd=${desktopMateDir}`);
    appendAiBridgeLog(`[launch] VITE_DEV_SERVER_URL removed=${!env.VITE_DEV_SERVER_URL}`);

    try {
      launchDetached(command, args, desktopMateDir, { env });
      return {
        ok: true,
        message: "DesktopMate development app was started.",
        workspaceRoot,
        aiBridge: aiBridgeResult.aiBridge,
        desktopMateStarted: true,
        aiBridgeStarted: aiBridgeResult.ok,
      };
    } catch (error) {
      const errorDetails = [
        `code=${error?.code ?? ""}`,
        `errno=${error?.errno ?? ""}`,
        `syscall=${error?.syscall ?? ""}`,
        `command=${command}`,
        `args=${args.join(" ")}`,
        `cwd=${desktopMateDir}`,
      ].join("\n");
      return {
        ok: false,
        message: `Failed to start DesktopMate development app. ${error?.message ?? ""}\n${errorDetails}`,
        workspaceRoot,
        aiBridge: aiBridgeResult.aiBridge,
        desktopMateStarted: false,
        aiBridgeStarted: aiBridgeResult.ok,
      };
    }
  }

  const status = appInstallStatus();
  if (!status.installed) {
    return {
      ok: false,
      message: "아직 앱을 다운받은 상태가 아닙니다.",
      status,
    };
  }

  if (!status.exe) {
    return {
      ok: false,
      message: "실행에 문제가 생겼습니다. 재설치 해주십시오.",
      status,
    };
  }

  const aiBridgeResult = await startInstalledAiBridge("app-launch");
  const paths = resolveInstalledRuntimePaths();
  const launcherConfig = readLauncherConfig();
  const env = buildDesktopMateEnvironment({
    GIGACHAD_INSTALL_ROOT: paths.installRoot,
    DESKTOPMATE_CHARACTER_CODE: normalizeLauncherCharacterCode(launcherConfig.characterCode),
  });

  appendAiBridgeLog(`[launch] Launcher mode=packaged`);
  appendAiBridgeLog(`[launch] DesktopMate target=${status.exe}`);
  appendAiBridgeLog(`[launch] DesktopMate cwd=${path.dirname(status.exe)}`);
  appendAiBridgeLog(`[launch] VITE_DEV_SERVER_URL removed=${!env.VITE_DEV_SERVER_URL}`);

  try {
    launchDetached(status.exe, [], path.dirname(status.exe), {
      env,
    });
    return {
      ok: true,
      message: "본 앱을 실행했습니다.",
      status,
      aiBridge: aiBridgeResult.aiBridge,
      desktopMateStarted: true,
      aiBridgeStarted: aiBridgeResult.ok,
    };
  } catch (error) {
    return {
      ok: false,
      message: `실행에 문제가 생겼습니다. 재설치 해주십시오. ${error?.message ?? ""}`,
      status,
      aiBridge: aiBridgeResult.aiBridge,
      desktopMateStarted: false,
      aiBridgeStarted: aiBridgeResult.ok,
    };
  }
}

async function checkPython() {
  const pyLauncher = await runProcess("py", ["-3.11", "--version"]);
  if (pyLauncher.ok) {
    return {
      ok: true,
      recommended: true,
      command: "py -3.11 --version",
      version: (pyLauncher.stdout || pyLauncher.stderr).trim(),
    };
  }

  const python = await runProcess("python", ["--version"]);
  return {
    ok: python.ok,
    recommended: false,
    command: "python --version",
    version: (python.stdout || python.stderr).trim(),
    message: python.ok
      ? "Python은 발견됐지만 3.11 여부는 확인하지 못했습니다."
      : "Python을 찾지 못했습니다. Python 3.11 설치를 권장합니다.",
  };
}

async function startPythonInstaller() {
  try {
    launchPowerShellWindow("winget install -e --id Python.Python.3.11", process.cwd());
    return {
      ok: true,
      message: "Python 3.11 설치 명령을 PowerShell 창에서 실행했습니다.",
    };
  } catch (error) {
    return {
      ok: false,
      message: `Python 설치 명령 실행에 실패했습니다. ${error?.message ?? "알 수 없는 오류"}`,
    };
  }
}

function profileListFromPayload(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.characters)) return payload.characters;
  if (Array.isArray(payload?.character_profiles)) return payload.character_profiles;
  if (Array.isArray(payload?.profiles)) return payload.profiles;
  if (payload?.character_code) return [payload];
  return [];
}

function profileName(profile) {
  return profile.character_name || profile.display_name || profile.name || profile.character_code;
}

function resolveCharacterAssetUrl(code, assetPath) {
  if (!assetPath) return `${characterAssetsUrl}/${code}/thumbnail.png`;
  if (/^https?:\/\//i.test(assetPath)) return assetPath;
  if (assetPath.startsWith("/")) return `${serverOrigin}${assetPath}`;
  return `${characterAssetsUrl}/${code}/${assetPath.replace(/^\.?\//, "")}`;
}

function isCharacterInstalled(code) {
  const root = getAppContentRoot();
  if (!root) return false;

  const databaseDir = path.join(root, "database_by_json", code);
  const assetDir = path.join(root, "DesktopMate", "src", "assets", "character", code);
  return fsSync.existsSync(databaseDir) || fsSync.existsSync(assetDir);
}

async function listAvailableCharacters() {
  try {
    const response = await fetchWithTimeout(characterCatalogUrl, 15000);
    if (!response.ok) {
      return {
        ok: false,
        message: `캐릭터 목록을 가져오지 못했습니다. 상태 코드: ${response.status}`,
        profiles: [],
      };
    }

    const payload = await response.json();
    const profiles = profileListFromPayload(payload)
      .filter((profile) => profile && profile.character_code)
      .map((profile) => {
        const code = String(profile.character_code);
        const thumbnailPath = profile.thumbnail || profile.thumbnail_path || profile.thumbnail_file || profile.thumbnailUrl;
        return {
          ...profile,
          character_code: code,
          character_name: profileName(profile),
          thumbnailUrl: resolveCharacterAssetUrl(code, thumbnailPath || "thumbnail.png"),
          thumbnailFallbackUrl: resolveCharacterAssetUrl(code, "thumbnail.jpg"),
          installed: isCharacterInstalled(code),
        };
      });

    return {
      ok: true,
      message: "캐릭터 목록을 가져왔습니다.",
      profiles,
      catalogUrl: characterCatalogUrl,
      installRoot: getAppContentRoot(),
    };
  } catch (error) {
    return {
      ok: false,
      message: `캐릭터 목록 요청에 실패했습니다. ${error?.message ?? "알 수 없는 오류"}`,
      profiles: [],
      catalogUrl: characterCatalogUrl,
      installRoot: getAppContentRoot(),
    };
  }
}

function sanitizeCharacterCode(code) {
  const normalized = String(code || "").trim();
  if (!/^[a-zA-Z0-9_-]+$/.test(normalized)) {
    throw new Error("Invalid character code.");
  }
  return normalized;
}

function characterPackageUrl(code) {
  return `${serverOrigin}/tester/download-character?character_code=${encodeURIComponent(code)}`;
}

async function detectCharacterPackageRoot(stagingDir, code) {
  const directCodeDir = path.join(stagingDir, code);
  if (fsSync.existsSync(directCodeDir)) return directCodeDir;

  if (fsSync.existsSync(path.join(stagingDir, "manifest.json")) || fsSync.existsSync(path.join(stagingDir, "character_profile.json"))) {
    return stagingDir;
  }

  const entries = await fs.readdir(stagingDir, { withFileTypes: true });
  const directories = entries.filter((entry) => entry.isDirectory());
  if (directories.length === 1) return path.join(stagingDir, directories[0].name);

  return stagingDir;
}

function profileFromPayload(payload, code) {
  return profileListFromPayload(payload).find((profile) => profile?.character_code === code) || null;
}

async function readJsonFile(filePath, fallback) {
  try {
    const text = await fs.readFile(filePath, "utf8");
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

function mergeProfilePayload(targetPayload, profile) {
  if (!profile) return targetPayload;

  let output = targetPayload;
  let profiles;
  let key = null;

  if (Array.isArray(targetPayload)) {
    profiles = targetPayload;
  } else if (Array.isArray(targetPayload?.characters)) {
    profiles = targetPayload.characters;
    key = "characters";
  } else if (Array.isArray(targetPayload?.character_profiles)) {
    profiles = targetPayload.character_profiles;
    key = "character_profiles";
  } else if (Array.isArray(targetPayload?.profiles)) {
    profiles = targetPayload.profiles;
    key = "profiles";
  } else {
    output = [];
    profiles = output;
  }

  const index = profiles.findIndex((item) => item?.character_code === profile.character_code);
  if (index >= 0) {
    profiles[index] = profile;
  } else {
    profiles.push(profile);
  }

  if (key) output[key] = profiles;
  return output;
}

async function mergeCharacterProfile(packageRoot, installRoot, code) {
  const sourceProfilePath = path.join(packageRoot, "character_profile.json");
  if (!fsSync.existsSync(sourceProfilePath)) return false;

  const sourcePayload = await readJsonFile(sourceProfilePath, null);
  const sourceProfile = profileFromPayload(sourcePayload, code) || sourcePayload;
  if (!sourceProfile?.character_code) return false;

  const profileDir = path.join(installRoot, "database_by_json", "character_profile");
  const targetProfilePath = path.join(profileDir, "character_profile.json");
  await fs.mkdir(profileDir, { recursive: true });

  const targetPayload = await readJsonFile(targetProfilePath, []);
  const mergedPayload = mergeProfilePayload(targetPayload, sourceProfile);
  await fs.writeFile(targetProfilePath, `${JSON.stringify(mergedPayload, null, 2)}\n`, "utf8");
  return true;
}

async function installCharacterFiles(packageRoot, installRoot, code) {
  const databaseSource = fsSync.existsSync(path.join(packageRoot, "database_by_json", code))
    ? path.join(packageRoot, "database_by_json", code)
    : packageRoot;
  const assetSource = fsSync.existsSync(path.join(packageRoot, "DesktopMate", "src", "assets", "character", code))
    ? path.join(packageRoot, "DesktopMate", "src", "assets", "character", code)
    : packageRoot;

  const databaseTarget = path.join(installRoot, "database_by_json", code);
  const assetTarget = path.join(installRoot, "DesktopMate", "src", "assets", "character", code);
  await fs.mkdir(databaseTarget, { recursive: true });
  await fs.mkdir(assetTarget, { recursive: true });

  let jsonCount = 0;
  const excludedJson = new Set(["manifest.json", "character_profile.json", "package-manifest.json"]);
  const databaseEntries = await fs.readdir(databaseSource, { withFileTypes: true });
  for (const entry of databaseEntries) {
    if (!entry.isFile()) continue;
    if (path.extname(entry.name).toLowerCase() !== ".json") continue;
    if (excludedJson.has(entry.name)) continue;

    await fs.copyFile(path.join(databaseSource, entry.name), path.join(databaseTarget, entry.name));
    jsonCount += 1;
  }

  const manifestSource = path.join(assetSource, "manifest.json");
  if (fsSync.existsSync(manifestSource)) {
    await fs.copyFile(manifestSource, path.join(assetTarget, "manifest.json"));
  }

  for (const directoryName of ["drag", "events", "idle"]) {
    const sourceDir = path.join(assetSource, directoryName);
    if (fsSync.existsSync(sourceDir)) {
      await fs.rm(path.join(assetTarget, directoryName), { recursive: true, force: true });
      await fs.cp(sourceDir, path.join(assetTarget, directoryName), { recursive: true });
    }
  }

  for (const thumbnailName of ["thumbnail.png", "thumbnail.jpg", "thumbnail.jpeg", "thumbnail.webp"]) {
    const sourceThumbnail = path.join(packageRoot, thumbnailName);
    if (fsSync.existsSync(sourceThumbnail)) {
      await fs.copyFile(sourceThumbnail, path.join(assetTarget, thumbnailName));
    }
  }

  const profileMerged = await mergeCharacterProfile(packageRoot, installRoot, code);

  return {
    jsonCount,
    profileMerged,
    databaseTarget,
    assetTarget,
  };
}

async function installCharacterPackage(characterCode) {
  let tempRoot;

  try {
    const code = sanitizeCharacterCode(characterCode);
    const installRoot = getAppContentRoot();
    if (!installRoot) {
      return {
        ok: false,
        message: "앱 설치 폴더를 찾지 못했습니다. Apps 탭에서 본 앱 패키지를 먼저 설치해 주세요.",
      };
    }

    const url = characterPackageUrl(code);
    const response = await fetchWithTimeout(url, 180000);
    if (!response.ok) {
      return {
        ok: false,
        message: `캐릭터 패키지 다운로드에 실패했습니다. 상태 코드: ${response.status}`,
        status: response.status,
        characterCode: code,
      };
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    tempRoot = path.join(app.getPath("temp"), `gigachad-character-${code}-${Date.now()}`);
    const zipPath = path.join(tempRoot, `${code}.zip`);
    const stagingDir = path.join(tempRoot, "staging");
    await fs.mkdir(tempRoot, { recursive: true });
    await fs.writeFile(zipPath, buffer);

    const expandResult = await expandArchive(zipPath, stagingDir);
    await fs.rm(zipPath, { force: true }).catch(() => {});
    if (!expandResult.ok) {
      return {
        ok: false,
        message: "캐릭터 ZIP 압축 해제에 실패했습니다.",
        detail: expandResult.stderr || expandResult.stdout,
        characterCode: code,
      };
    }

    const packageRoot = await detectCharacterPackageRoot(stagingDir, code);
    const installResult = await installCharacterFiles(packageRoot, installRoot, code);

    return {
      ok: true,
      message: `${code} 캐릭터 리소스를 설치했습니다.`,
      characterCode: code,
      bytes: buffer.length,
      installRoot,
      ...installResult,
    };
  } catch (error) {
    return {
      ok: false,
      message: `캐릭터 설치에 실패했습니다. ${error?.message ?? "알 수 없는 오류"}`,
      characterCode,
    };
  } finally {
    await removeTempPath(tempRoot);
  }
}

ipcMain.handle("launcher:get-status", () => ({
  launcher: launcherInstallStatus(),
  app: appInstallStatus(),
  aiBridge: getAiBridgeStatus(),
}));

ipcMain.handle("launcher:install-self", (_event, options = {}) =>
  installLauncherToProgramFiles(Boolean(options.createDesktopShortcut)),
);

ipcMain.handle("launcher:install-app-package", () => downloadAndInstallAppPackage());

ipcMain.handle("launcher:install-app-package-files", () => downloadAndUnpackAppPackage());

ipcMain.handle("launcher:install-app-dependencies", () => installAppPackageDependencies());

ipcMain.handle("launcher:launch-installed-app", () => launchInstalledApp());

ipcMain.handle("launcher-config:get", () => publicLauncherConfig());

ipcMain.handle("launcher-config:set-character", (_event, characterCode) => setLauncherCharacter(characterCode));

ipcMain.handle("ai-bridge:get-status", () => getAiBridgeStatus());

ipcMain.handle("ai-bridge:start", () => startInstalledAiBridge("manual-start"));

ipcMain.handle("ai-bridge:restart", () => restartInstalledAiBridge("manual-restart"));

ipcMain.handle("ai-bridge:stop", () => stopInstalledAiBridge());

ipcMain.handle("launcher:run-development-app", () => runDevelopmentApp());

ipcMain.handle("launcher:check-python", () => checkPython());

ipcMain.handle("launcher:start-python-installer", () => startPythonInstaller());

ipcMain.handle("launcher:list-characters", () => listAvailableCharacters());

ipcMain.handle("launcher:install-character", (_event, characterCode) => installCharacterPackage(characterCode));

ipcMain.handle("launcher:quit", () => {
  app.quit();
});

ipcMain.handle("launcher:test-server", async () => {
  try {
    const response = await fetchWithTimeout(serverTestUrl, 10000);
    const body = await response.text();
    const contentType = response.headers.get("content-type") ?? "";
    const looksLikeHtml = /<!doctype html|<html[\s>]/i.test(body) || contentType.includes("text/html");

    if (!response.ok || !looksLikeHtml) {
      return {
        ok: false,
        url: serverTestUrl,
        status: response.status,
        statusText: response.statusText,
        error: `응답은 받았지만 index.html로 판단되지 않습니다. 상태 코드: ${response.status}`,
        body,
      };
    }

    return {
      ok: true,
      url: serverTestUrl,
      status: response.status,
      statusText: response.statusText,
      body,
    };
  } catch (error) {
    const isAbort = error?.name === "AbortError";
    return {
      ok: false,
      url: serverTestUrl,
      error: isAbort
        ? "요청 시간이 초과되었습니다. 서버 응답이 없습니다."
        : `네트워크 연결에 실패했습니다. ${error?.message ?? "알 수 없는 오류"}`,
    };
  }
});

ipcMain.handle("launcher:download-test-file", async (_event, targetKey) => {
  const target = downloadTargets[targetKey];

  if (!target) {
    return {
      ok: false,
      error: "알 수 없는 다운로드 테스트 항목입니다.",
    };
  }

  try {
    const response = await fetchWithTimeout(target.url, 120000);

    if (!response.ok) {
      return {
        ok: false,
        url: target.url,
        status: response.status,
        statusText: response.statusText,
        error: `파일 요청에 실패했습니다. 상태 코드: ${response.status}`,
      };
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const downloadPath = path.join(app.getPath("downloads"), target.filename);
    await fs.writeFile(downloadPath, buffer);

    const contentType = response.headers.get("content-type") ?? "";
    const result = {
      ok: true,
      url: target.url,
      status: response.status,
      statusText: response.statusText,
      contentType,
      bytes: buffer.length,
      savedPath: downloadPath,
      filename: target.filename,
    };

    if (target.preview) {
      result.previewDataUrl = `data:${contentType || "image/png"};base64,${buffer.toString("base64")}`;
    }

    return result;
  } catch (error) {
    const isAbort = error?.name === "AbortError";
    return {
      ok: false,
      url: target.url,
      error: isAbort
        ? "다운로드 요청 시간이 초과되었습니다."
        : `파일 다운로드에 실패했습니다. ${error?.message ?? "알 수 없는 오류"}`,
    };
  }
});

app.whenReady().then(() => {
  createMainWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  if (aiBridgeProcess) {
    killAiBridgeProcess(aiBridgeProcess);
    aiBridgeProcess = null;
  }
});
