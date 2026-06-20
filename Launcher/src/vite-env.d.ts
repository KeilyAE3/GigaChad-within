/// <reference types="vite/client" />

type DownloadTargetKey = "sampleImage" | "simpleZip" | "apiZip";

type HtmlTestResult = {
  ok: boolean;
  url: string;
  status?: number;
  statusText?: string;
  body?: string;
  error?: string;
};

type DownloadTestResult = {
  ok: boolean;
  url?: string;
  status?: number;
  statusText?: string;
  contentType?: string;
  bytes?: number;
  savedPath?: string;
  filename?: string;
  previewDataUrl?: string;
  error?: string;
};

type LauncherInstallStatus = {
  installed: boolean;
  installDir: string;
  installedExe: string;
  sourceDir: string;
  runningFromInstallDir: boolean;
};

type AppInstallStatus = {
  installed: boolean;
  appDir: string;
  exe?: string;
  canLaunch: boolean;
};

type LauncherStatus = {
  launcher: LauncherInstallStatus;
  app: AppInstallStatus;
};

type ActionResult = {
  ok: boolean;
  message?: string;
  detail?: string;
  bytes?: number;
  status?: LauncherStatus | LauncherInstallStatus | AppInstallStatus;
  appStatus?: AppInstallStatus;
  workspaceRoot?: string;
};

type PythonStatus = {
  ok: boolean;
  recommended: boolean;
  command: string;
  version?: string;
  message?: string;
};

interface Window {
  launcher?: {
    getStatus: () => Promise<LauncherStatus>;
    installSelf: (options: { createDesktopShortcut: boolean }) => Promise<ActionResult>;
    installAppPackage: () => Promise<ActionResult>;
    launchInstalledApp: () => Promise<ActionResult>;
    runDevelopmentApp: () => Promise<ActionResult>;
    checkPython: () => Promise<PythonStatus>;
    startPythonInstaller: () => Promise<ActionResult>;
    testServer: () => Promise<HtmlTestResult>;
    downloadTestFile: (targetKey: DownloadTargetKey) => Promise<DownloadTestResult>;
    quit: () => Promise<void>;
  };
}
