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

type CharacterProfile = {
  character_code: string;
  character_name?: string;
  original_name?: string;
  role?: string;
  concept?: string;
  profile_json?: unknown;
  thumbnailUrl?: string;
  thumbnailFallbackUrl?: string;
  installed?: boolean;
  [key: string]: unknown;
};

type CharacterListResult = {
  ok: boolean;
  message?: string;
  profiles: CharacterProfile[];
  catalogUrl?: string;
  installRoot?: string | null;
};

type CharacterInstallResult = ActionResult & {
  characterCode?: string;
  installRoot?: string;
  databaseTarget?: string;
  assetTarget?: string;
  jsonCount?: number;
  profileMerged?: boolean;
};

type LauncherInstallStatus = {
  installed: boolean;
  installDir: string;
  installedExe: string;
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
  aiBridge?: AiBridgeStatus;
};

type AiBridgeStatus = {
  status: "stopped" | "starting" | "ready" | "error";
  ready: boolean;
  pid?: number | null;
  lastError?: string | null;
  installRoot?: string;
  mode?: "development" | "packaged";
  pythonPath?: string;
  scriptPath?: string;
  logPath?: string;
};

type LauncherConfig = {
  configPath: string;
  characterCode: string;
};

type ActionResult = {
  ok: boolean;
  message?: string;
  detail?: string;
  bytes?: number;
  status?: LauncherStatus | LauncherInstallStatus | AppInstallStatus;
  appStatus?: AppInstallStatus;
  aiBridge?: AiBridgeStatus;
  config?: LauncherConfig;
  desktopMateStarted?: boolean;
  aiBridgeStarted?: boolean;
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
    installAppPackageFiles: () => Promise<ActionResult>;
    installAppDependencies: () => Promise<ActionResult>;
    launchInstalledApp: () => Promise<ActionResult>;
    getLauncherConfig: () => Promise<LauncherConfig>;
    setLauncherCharacter: (characterCode: string) => Promise<ActionResult>;
    getAiBridgeStatus: () => Promise<AiBridgeStatus>;
    startAiBridge: () => Promise<ActionResult>;
    restartAiBridge: () => Promise<ActionResult>;
    stopAiBridge: () => Promise<ActionResult>;
    runDevelopmentApp: () => Promise<ActionResult>;
    checkPython: () => Promise<PythonStatus>;
    startPythonInstaller: () => Promise<ActionResult>;
    listCharacters: () => Promise<CharacterListResult>;
    installCharacter: (characterCode: string) => Promise<CharacterInstallResult>;
    testServer: () => Promise<HtmlTestResult>;
    downloadTestFile: (targetKey: DownloadTargetKey) => Promise<DownloadTestResult>;
    quit: () => Promise<void>;
  };
}
