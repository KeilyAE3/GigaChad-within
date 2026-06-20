const { app, BrowserWindow, ipcMain } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const fsSync = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

let mainWindow;

const productName = "GigaChad Within Launcher";
const programFilesRoot = process.env.ProgramFiles || "C:\\Program Files";
const launcherInstallDir = path.join(programFilesRoot, "GigaChadWithin", "Launcher");
const launcherExeName = "GigaChad Within Launcher.exe";
const appInstallDirName = "GigaChadWithin";
const appPackageUrl = "http://2243104.dauswc.org/tester/download?filename=GigaChad-within-package.zip";
const serverTestUrl = "http://2243104.dauswc.org/";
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
    url: "http://2243104.dauswc.org/tester/download?filename=GigaChad-within.zip",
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

function getLauncherSourceDir() {
  if (app.isPackaged) return path.dirname(process.execPath);

  const packagedDevDir = path.resolve(__dirname, "..", "release", "win-unpacked");
  if (fsSync.existsSync(path.join(packagedDevDir, launcherExeName))) {
    return packagedDevDir;
  }

  return path.resolve(__dirname, "..");
}

function getDevWorkspaceRoot() {
  const appDir = appDataInstallDir();
  if (fsSync.existsSync(path.join(appDir, "DesktopMate"))) return appDir;

  const repoRoot = path.resolve(__dirname, "..", "..");
  if (fsSync.existsSync(path.join(repoRoot, "DesktopMate"))) return repoRoot;

  return process.cwd();
}

function findInstalledAppExe() {
  const root = appDataInstallDir();
  const candidates = [
    path.join(root, "GigaChad-within.exe"),
    path.join(root, "GigaChadWithin.exe"),
    path.join(root, "DesktopMate", "release", "win-unpacked", "DesktopMate.exe"),
    path.join(root, "DesktopMate", "release", "win-unpacked", "Desktop Mate.exe"),
    path.join(root, "DesktopMate", "release", "win-unpacked", "GigaChad-within.exe"),
  ];

  return candidates.find((candidate) => fsSync.existsSync(candidate));
}

function launcherInstallStatus() {
  const installedExe = path.join(launcherInstallDir, launcherExeName);
  const sourceDir = getLauncherSourceDir();
  const currentExe = app.isPackaged ? process.execPath : undefined;

  return {
    installed: fsSync.existsSync(installedExe),
    installDir: launcherInstallDir,
    installedExe,
    sourceDir,
    runningFromInstallDir: Boolean(currentExe && path.resolve(currentExe).startsWith(path.resolve(launcherInstallDir))),
  };
}

function appInstallStatus() {
  const root = appDataInstallDir();
  const exe = findInstalledAppExe();
  return {
    installed: fsSync.existsSync(root),
    appDir: root,
    exe,
    canLaunch: Boolean(exe),
  };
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

async function createLauncherInstallScript() {
  const scriptPath = path.join(app.getPath("temp"), `gigachad-launcher-install-${Date.now()}.ps1`);
  const script = `
param(
  [Parameter(Mandatory=$true)][string]$SourceDir,
  [Parameter(Mandatory=$true)][string]$InstallDir,
  [Parameter(Mandatory=$true)][string]$ExeName,
  [string]$CreateDesktopShortcut = "0"
)

$ErrorActionPreference = "Stop"
$programRoot = Split-Path -Parent $InstallDir
New-Item -ItemType Directory -Force -Path $programRoot | Out-Null
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
Copy-Item -LiteralPath (Join-Path $SourceDir "*") -Destination $InstallDir -Recurse -Force

$exePath = Join-Path $InstallDir $ExeName
if (!(Test-Path -LiteralPath $exePath)) {
  throw "Launcher executable was not found after copy: $exePath"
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
`;
  await fs.writeFile(scriptPath, script, "utf8");
  return scriptPath;
}

async function installLauncherToProgramFiles(createDesktopShortcut) {
  const status = launcherInstallStatus();
  const sourceDir = status.sourceDir;

  if (!fsSync.existsSync(sourceDir)) {
    return {
      ok: false,
      message: "복사할 런처 패키지 폴더를 찾지 못했습니다.",
      status,
    };
  }

  const scriptPath = await createLauncherInstallScript();
  const command = [
    "Start-Process",
    "-FilePath",
    `'${escapePowerShellSingleQuoted(powershellPath())}'`,
    "-ArgumentList",
    `'-NoProfile -ExecutionPolicy Bypass -File \"${scriptPath}\" -SourceDir \"${sourceDir}\" -InstallDir \"${launcherInstallDir}\" -ExeName \"${launcherExeName}\" -CreateDesktopShortcut \"${createDesktopShortcut ? "1" : "0"}\"'`,
    "-Verb RunAs",
    "-Wait",
  ].join(" ");

  const result = await runProcess(powershellPath(), ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", command], {
    windowsHide: false,
  });
  const nextStatus = launcherInstallStatus();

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
    message: "런처를 Program Files에 복사하고 시작 메뉴 바로가기를 만들었습니다.",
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
    { cwd: packageRoot, timeout: 120000 },
  );
}

async function downloadAndInstallAppPackage() {
  const response = await fetchWithTimeout(appPackageUrl, 180000);
  if (!response.ok) {
    return {
      ok: false,
      message: `패키지 다운로드에 실패했습니다. 상태 코드: ${response.status}`,
      status: response.status,
    };
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  const tempRoot = path.join(app.getPath("temp"), `gigachad-package-${Date.now()}`);
  const zipPath = path.join(tempRoot, "GigaChad-within-package.zip");
  const stagingDir = path.join(tempRoot, "staging");
  await fs.mkdir(tempRoot, { recursive: true });
  await fs.writeFile(zipPath, buffer);

  const expandResult = await expandArchive(zipPath, stagingDir);
  if (!expandResult.ok) {
    return {
      ok: false,
      message: "ZIP 압축 해제에 실패했습니다.",
      detail: expandResult.stderr || expandResult.stdout,
    };
  }

  const packageRoot = await detectPackageRoot(stagingDir);
  const installDir = appDataInstallDir();
  await fs.rm(installDir, { recursive: true, force: true });
  await fs.mkdir(path.dirname(installDir), { recursive: true });
  await fs.cp(packageRoot, installDir, { recursive: true });

  const installResult = await runPackageInstallScript(installDir);
  if (!installResult.ok) {
    return {
      ok: false,
      message: "패키지는 복사됐지만 install.ps1 실행에 실패했습니다.",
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
}

function launchDetached(command, args, cwd) {
  const child = spawn(command, args, {
    cwd,
    detached: true,
    stdio: "ignore",
    windowsHide: false,
  });
  child.unref();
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

  try {
    launchDetached(status.exe, [], path.dirname(status.exe));
    return {
      ok: true,
      message: "본 앱을 실행했습니다.",
      status,
    };
  } catch (error) {
    return {
      ok: false,
      message: `실행에 문제가 생겼습니다. 재설치 해주십시오. ${error?.message ?? ""}`,
      status,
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
      ? "Python은 발견됐지만 3.11 여부는 확인되지 않았습니다."
      : "Python을 찾지 못했습니다. Python 3.11 설치를 권장합니다.",
  };
}

async function startPythonInstaller() {
  try {
    launchPowerShellWindow("winget install -e --id Python.Python.3.11", process.cwd());
    return {
      ok: true,
      message: "Python 3.11 설치 명령을 새 PowerShell 창에서 실행했습니다.",
    };
  } catch (error) {
    return {
      ok: false,
      message: `Python 설치 명령 실행에 실패했습니다. ${error?.message ?? "알 수 없는 오류"}`,
    };
  }
}

ipcMain.handle("launcher:get-status", () => ({
  launcher: launcherInstallStatus(),
  app: appInstallStatus(),
}));

ipcMain.handle("launcher:install-self", (_event, options = {}) =>
  installLauncherToProgramFiles(Boolean(options.createDesktopShortcut)),
);

ipcMain.handle("launcher:install-app-package", () => downloadAndInstallAppPackage());

ipcMain.handle("launcher:launch-installed-app", () => launchInstalledApp());

ipcMain.handle("launcher:run-development-app", () => runDevelopmentApp());

ipcMain.handle("launcher:check-python", () => checkPython());

ipcMain.handle("launcher:start-python-installer", () => startPythonInstaller());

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
        error: `응답은 받았지만 index.html로 판단되지 않았습니다. 상태 코드: ${response.status}`,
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
