const { app, BrowserWindow, ipcMain, screen } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const minMateWindowSize = { width: 260, height: 240 };
let mateWindowSize = { ...minMateWindowSize };
const floorGap = 18;
const tickMs = 45;
const gravity = 2.4;
const reactionIdleSettleMs = 900;
const returnWaitMs = 2000;
const wakeUpMs = 1200;
const idleBehaviorWeights = {
  idle: 35,
  sit: 28,
  kira: 12,
  walk: 25,
};
const autoBehaviorDurations = {
  idle: [3000, 7000],
  sit: [4600, 5200],
  kira: [1600, 2600],
  walk: [1500, 4500],
  landing: [1000, 1800],
};
const walkDistanceRangePx = [80, 320];
const walkEdgeMarginPx = 140;
// Launcher should reuse this file name and schema when it writes selectedCharacterCode.
const CONFIG_VERSION = 1;
const CONFIG_FILENAME = "desktopmate-config.json";

let mateWindow;
let settingsWindow;
let behaviorTimer;
let fileEventAdapter;
let webcamProcess = null;
let dragOffset = null;
let interactionTimer = null;
let presenceReturnTimer = null;
let presenceWakeTimer = null;
let displayMetricsTimer = null;
let mateVisualRect = {
  left: 124,
  top: 114,
  width: 112,
  height: 112,
};

const mate = {
  state: "idle",
  previousState: "idle",
  direction: 1,
  surfaceType: "floor",
  velocityY: 0,
  wallDirection: -1,
  stateUntil: Date.now() + randomBetween(4000, 10000),
  focusMode: false,
  autoMovementPausedUntil: 0,
  presenceMode: "normal",
  autoAction: null,
  previousAutoAction: null,
};

function rendererUrl(windowName) {
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) return `${devServerUrl}?window=${windowName}`;

  const indexPath = path.join(app.getAppPath(), "dist", "index.html");
  return `${pathToFileURL(indexPath).toString()}?window=${windowName}`;
}

function getAnimationManifest() {
  try {
    const manifestPath = path.join(__dirname, "..", "src", "assets", "character", resolveSelectedCharacterCode(), "manifest.json");
    return JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch {
    return null;
  }
}

function isManifestAnimationEnabled(animationKey) {
  const manifest = getAnimationManifest();
  const animation = manifest?.animations?.[animationKey];
  if (!animation) return false;
  if (Array.isArray(animation)) return animation.length > 0;
  if (animation.enabled === false) return false;
  if (Array.isArray(animation.variants)) {
    return animation.variants.some((variant) => {
      if (Array.isArray(variant)) return variant.length > 0;
      return variant?.enabled !== false && Array.isArray(variant?.frames) && variant.frames.length > 0;
    });
  }
  return Array.isArray(animation.frames) && animation.frames.length > 0;
}

function canUseWallActions() {
  return (
    isManifestAnimationEnabled("crawl-wall-left") &&
    isManifestAnimationEnabled("crawl-wall-right") &&
    isManifestAnimationEnabled("cling-wall")
  );
}

function isAutoMovementPaused() {
  return Date.now() < mate.autoMovementPausedUntil;
}

function resolveEventBridgeDir() {
  const explicitBridgeDir = process.env.DESKTOPMATE_EVENT_BRIDGE_PATH;
  if (explicitBridgeDir) return explicitBridgeDir;

  const installRoot = process.env.GIGACHAD_INSTALL_ROOT;
  if (installRoot) return path.join(installRoot, "event-bridge");

  const appRoot = app.getAppPath();
  const bridgeDirCandidates = [
    path.join(path.dirname(appRoot), "event-bridge"),
    path.resolve(process.cwd(), "..", "event-bridge"),
  ];
  const existingBridgeDir = bridgeDirCandidates.find((candidate) => fs.existsSync(candidate));
  return existingBridgeDir ?? bridgeDirCandidates[0];
}

function readCharacterCatalog() {
  try {
    const catalogPath = path.join(__dirname, "..", "src", "characters", "characterCatalog.json");
    const parsed = JSON.parse(fs.readFileSync(catalogPath, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function pauseAutoMovement(durationMs = 2200) {
  mate.autoMovementPausedUntil = Date.now() + durationMs + reactionIdleSettleMs;
  if (mate.state !== "drag" && mate.state !== "fall" && mate.state !== "focus") {
    mate.velocityY = 0;
    enterState("idle", durationMs + reactionIdleSettleMs);
  }
}

function resolveEventBridgePath() {
  return path.join(resolveEventBridgeDir(), "mate-events.jsonl");
}

function resolveAiRequestPath() {
  return path.join(resolveEventBridgeDir(), "ai-requests.jsonl");
}

function resolveWebcamCommandPath() {
  return path.join(resolveEventBridgeDir(), "mate-cam-command.txt");
}

const defaultDialogueCharacterCode = "bocchi_gotoh";
const dialogueCharacterAliases = {
  bocchi_the_rock: "bocchi_gotoh",
  zundamon_demo: "zundamon",
};
const supportedAiCharacterCodes = new Set(["bocchi_gotoh", "blooky", "zundamon"]);

function normalizeDialogueCharacterCode(characterCode) {
  const normalized = typeof characterCode === "string" ? characterCode.trim() : "";
  if (!normalized) return defaultDialogueCharacterCode;
  return dialogueCharacterAliases[normalized] ?? normalized;
}

function normalizeAiRequestCharacterCode(characterCode) {
  const normalized = normalizeDialogueCharacterCode(characterCode);
  return supportedAiCharacterCodes.has(normalized) ? normalized : defaultDialogueCharacterCode;
}

function appendAiChatRequest(payload) {
  const rawMessage = typeof payload?.message === "string" ? payload.message.trim() : "";
  const requestId = typeof payload?.requestId === "string" ? payload.requestId.trim() : "";
  const createdAt = typeof payload?.createdAt === "string" ? payload.createdAt : new Date().toISOString();
  const characterCode = normalizeAiRequestCharacterCode(payload?.characterCode);

  if (!rawMessage) {
    return { ok: false, error: "empty_message" };
  }

  if (rawMessage.length > 1000) {
    return { ok: false, error: "message_too_long" };
  }

  if (!requestId) {
    return { ok: false, error: "missing_request_id" };
  }

  const request = {
    requestType: "ai_chat_request",
    requestId,
    source: "desktopmate_chat",
    characterCode,
    message: rawMessage,
    createdAt,
  };

  try {
    const requestPath = resolveAiRequestPath();
    fs.mkdirSync(path.dirname(requestPath), { recursive: true });
    fs.appendFileSync(requestPath, `${JSON.stringify(request)}\n`, "utf8");
    console.info("[AI Chat] request appended", { requestId, requestFile: requestPath });
    return { ok: true, requestId };
  } catch (error) {
    console.warn("[AiChatRequest] Failed to append AI request.", error);
    return { ok: false, error: "append_failed" };
  }
}

function resolveWorkspacePath(...segments) {
  const appRoot = app.getAppPath();
  return path.join(path.dirname(appRoot), ...segments);
}

function getDesktopMateConfigPath() {
  return path.join(app.getPath("userData"), CONFIG_FILENAME);
}

function readDesktopMateConfigFile() {
  const configPath = getDesktopMateConfigPath();
  try {
    if (!fs.existsSync(configPath)) {
      return { configVersion: CONFIG_VERSION, selectedCharacterCode: defaultDialogueCharacterCode };
    }

    const parsed = JSON.parse(fs.readFileSync(configPath, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { configVersion: CONFIG_VERSION, selectedCharacterCode: defaultDialogueCharacterCode };
    }

    return {
      configVersion: CONFIG_VERSION,
      selectedCharacterCode:
        typeof parsed.selectedCharacterCode === "string" ? parsed.selectedCharacterCode : defaultDialogueCharacterCode,
    };
  } catch (error) {
    console.warn("[DesktopMateConfig] Failed to read config. Using default character.", error);
    return { configVersion: CONFIG_VERSION, selectedCharacterCode: defaultDialogueCharacterCode };
  }
}

function writeDesktopMateConfigFile(config) {
  const configPath = getDesktopMateConfigPath();
  const nextConfig = {
    configVersion: CONFIG_VERSION,
    selectedCharacterCode: normalizeDialogueCharacterCode(config?.selectedCharacterCode),
  };
  const tempPath = `${configPath}.tmp`;

  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(tempPath, `${JSON.stringify(nextConfig, null, 2)}\n`, "utf8");
  fs.renameSync(tempPath, configPath);
  return nextConfig;
}

function getCatalogEntry(characterCode) {
  const normalizedCode = normalizeDialogueCharacterCode(characterCode);
  return readCharacterCatalog().find((entry) => entry?.characterCode === normalizedCode);
}

function isCatalogCharacterEnabled(characterCode) {
  return getCatalogEntry(characterCode)?.enabled === true;
}

function hasRequiredCharacterFrame(characterCode) {
  const entry = getCatalogEntry(characterCode);
  if (!entry?.requiredFrame) return false;
  return fs.existsSync(path.join(__dirname, "..", "src", "assets", "character", entry.requiredFrame));
}

function hasCharacterAnimationDefinition(characterCode) {
  const manifestPath = path.join(__dirname, "..", "src", "assets", "character", characterCode, "manifest.json");
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    return Boolean(manifest?.animations?.idle);
  } catch {
    return false;
  }
}

function isCharacterSelectable(characterCode) {
  const normalizedCode = normalizeDialogueCharacterCode(characterCode);
  if (!isCatalogCharacterEnabled(normalizedCode)) return false;
  if (!hasCharacterAnimationDefinition(normalizedCode)) return false;
  if (!hasRequiredCharacterFrame(normalizedCode)) return false;
  return resolveDialogueDatabaseDir(normalizedCode).databaseRoot !== undefined;
}

function resolveSelectedCharacterCode(requestedCharacterCode) {
  const envCharacterCode = process.env.DESKTOPMATE_CHARACTER_CODE?.trim();
  const config = readDesktopMateConfigFile();
  const candidate = normalizeDialogueCharacterCode(envCharacterCode || requestedCharacterCode || config.selectedCharacterCode);
  if (isCharacterSelectable(candidate)) return candidate;

  if (candidate !== defaultDialogueCharacterCode) {
    console.warn(`[DesktopMateConfig] Unknown or unavailable character="${candidate}". Falling back to ${defaultDialogueCharacterCode}.`);
  }
  return defaultDialogueCharacterCode;
}

function resolveDialogueCharacterCode(requestedCharacterCode) {
  return resolveSelectedCharacterCode(requestedCharacterCode);
}

function getDialogueRootCandidates() {
  const envDir = process.env.DESKTOPMATE_DIALOGUE_DIR?.trim();
  const appRoot = app.getAppPath();
  if (envDir) return [path.resolve(envDir)];

  const candidates = [
    resolveWorkspacePath("database_by_json"),
    resolveWorkspacePath("dialouges_byJSON"),
    path.resolve(process.cwd(), "..", "database_by_json"),
    path.resolve(process.cwd(), "..", "dialouges_byJSON"),
    path.resolve(appRoot, "..", "database_by_json"),
    path.resolve(appRoot, "..", "dialouges_byJSON"),
    path.resolve(__dirname, "..", "..", "database_by_json"),
    path.resolve(__dirname, "..", "..", "dialouges_byJSON"),
  ].filter(Boolean);

  return [...new Set(candidates.map((candidate) => path.resolve(candidate)))];
}

function getDialogueDatabaseFiles(databaseRoot, characterCode) {
  const characterDirectory = path.join(databaseRoot, characterCode);
  return {
    characterProfiles: path.join(databaseRoot, "character_profile", "character_profile.json"),
    eventTriggers: path.join(characterDirectory, `${characterCode}_event_trigger.json`),
    scoreTypes: path.join(characterDirectory, `${characterCode}_score_type.json`),
    dialogues: path.join(characterDirectory, `${characterCode}_dialogue.json`),
    dialogueEventConditions: path.join(characterDirectory, `${characterCode}_dialogue_event_condition.json`),
    dialogueScoreConditions: path.join(characterDirectory, `${characterCode}_dialogue_score_condition.json`),
    stateTypes: path.join(characterDirectory, `${characterCode}_state_type.json`),
    scoreUpdateConditions: path.join(characterDirectory, `${characterCode}_score_update_condition.json`),
  };
}

function findExistingFile(filePathOrCandidates) {
  if (Array.isArray(filePathOrCandidates)) {
    return filePathOrCandidates.find((candidate) => fs.existsSync(candidate));
  }

  return fs.existsSync(filePathOrCandidates) ? filePathOrCandidates : undefined;
}

function hasCharacterDialogueDatabaseFiles(databaseRoot, characterCode) {
  const files = getDialogueDatabaseFiles(databaseRoot, characterCode);
  const requiredFiles = { ...files };
  delete requiredFiles.stateTypes;
  return Object.values(requiredFiles).every((filePathOrCandidates) => Boolean(findExistingFile(filePathOrCandidates)));
}

function resolveDialogueDatabaseDir(characterCode) {
  const candidates = getDialogueRootCandidates();
  const found = candidates.find((candidate) => hasCharacterDialogueDatabaseFiles(candidate, characterCode));
  return {
    databaseRoot: found,
    characterDirectory: found ? path.join(found, characterCode) : undefined,
    searchedPaths: candidates,
  };
}

function readJsonFile(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function rowCount(value) {
  return Array.isArray(value) ? value.length : 0;
}

function readDialogueDatabase(options = {}) {
  const characterCode = resolveDialogueCharacterCode(options?.characterCode);
  const resolved = resolveDialogueDatabaseDir(characterCode);
  if (!resolved.databaseRoot) {
    console.warn(`[DialogueDB] external load failed for character=${characterCode}`);
    console.warn("[DialogueDB] using code fallback");
    return {
      ok: false,
      source: "fallback",
      characterCode,
      error: "dialogue_dir_not_found",
      searchedPaths: resolved.searchedPaths,
    };
  }

  try {
    const files = getDialogueDatabaseFiles(resolved.databaseRoot, characterCode);
    const data = {};
    data.characterProfiles = readJsonFile(files.characterProfiles);
    data.eventTriggers = readJsonFile(files.eventTriggers);
    data.scoreTypes = readJsonFile(files.scoreTypes);
    data.dialogues = readJsonFile(files.dialogues);
    data.dialogueEventConditions = readJsonFile(files.dialogueEventConditions);
    data.dialogueScoreConditions = readJsonFile(files.dialogueScoreConditions);
    data.scoreUpdateConditions = readJsonFile(files.scoreUpdateConditions);
    const stateTypesPath = findExistingFile(files.stateTypes);
    if (!stateTypesPath) {
      console.warn(`[DialogueDB] missing state type file for character=${characterCode}: ${files.stateTypes}`);
    }
    data.stateTypes = stateTypesPath ? readJsonFile(stateTypesPath) : [];

    const rowCounts = {
      characterProfiles: rowCount(data.characterProfiles),
      eventTriggers: rowCount(data.eventTriggers),
      scoreTypes: rowCount(data.scoreTypes),
      dialogues: rowCount(data.dialogues),
      dialogueEventConditions: rowCount(data.dialogueEventConditions),
      dialogueScoreConditions: rowCount(data.dialogueScoreConditions),
      stateTypes: rowCount(data.stateTypes),
      scoreUpdateConditions: rowCount(data.scoreUpdateConditions),
    };

    console.info("[DialogueDB] source=external");
    console.info(`[DialogueDB] character=${characterCode}`);
    console.info(`[DialogueDB] directory=${resolved.characterDirectory}`);
    console.info(`[DialogueDB] dialogues=${rowCounts.dialogues}`);
    console.info(`[DialogueDB] eventConditions=${rowCounts.dialogueEventConditions}`);
    console.info(`[DialogueDB] scoreConditions=${rowCounts.dialogueScoreConditions}`);
    console.info(`[DialogueDB] stateTypes=${rowCounts.stateTypes}`);

    return {
      ok: true,
      source: "external",
      characterCode,
      databaseRoot: resolved.databaseRoot,
      characterDirectory: resolved.characterDirectory,
      searchedPaths: resolved.searchedPaths,
      rowCounts,
      data,
    };
  } catch (error) {
    console.warn(`[DialogueDB] external load failed for character=${characterCode}`, error);
    console.warn("[DialogueDB] using code fallback");
    return {
      ok: false,
      source: "fallback",
      characterCode,
      databaseRoot: resolved.databaseRoot,
      characterDirectory: resolved.characterDirectory,
      error: error.message,
      searchedPaths: resolved.searchedPaths,
    };
  }
}

function listCharacters() {
  return readCharacterCatalog().map((entry) => {
    const characterCode = normalizeDialogueCharacterCode(entry?.characterCode);
    const dbResolved = resolveDialogueDatabaseDir(characterCode);
    const hasAnimationDefinition = hasCharacterAnimationDefinition(characterCode);
    const hasIdleFrame = hasRequiredCharacterFrame(characterCode);
    const enabled = entry?.enabled === true && Boolean(dbResolved.databaseRoot) && hasAnimationDefinition && hasIdleFrame;

    return {
      characterCode,
      displayName: typeof entry?.displayName === "string" ? entry.displayName : characterCode,
      enabled,
      previewFrame: typeof entry?.previewFrame === "string" ? entry.previewFrame : undefined,
      unavailableReason:
        entry?.enabled !== true
          ? "disabled"
          : !dbResolved.databaseRoot
            ? "missing_database"
            : !hasAnimationDefinition
              ? "missing_animation"
            : !hasIdleFrame
              ? "missing_idle_frame"
              : undefined,
    };
  });
}

function getDesktopMateConfig() {
  const savedConfig = readDesktopMateConfigFile();
  const selectedCharacterCode = resolveSelectedCharacterCode();
  let savedSelectedCharacterCode = normalizeDialogueCharacterCode(savedConfig.selectedCharacterCode);
  if (
    process.env.DESKTOPMATE_CHARACTER_CODE?.trim() &&
    selectedCharacterCode !== savedSelectedCharacterCode
  ) {
    writeDesktopMateConfigFile({ selectedCharacterCode });
    savedSelectedCharacterCode = selectedCharacterCode;
  }
  return {
    configVersion: CONFIG_VERSION,
    configPath: getDesktopMateConfigPath(),
    selectedCharacterCode,
    savedSelectedCharacterCode,
    envOverrideActive: Boolean(process.env.DESKTOPMATE_CHARACTER_CODE?.trim()),
    availableCharacters: listCharacters(),
  };
}

function setSelectedCharacter(characterCode) {
  const normalizedCode = normalizeDialogueCharacterCode(characterCode);
  if (!isCharacterSelectable(normalizedCode)) {
    return { ok: false, error: "character_unavailable", characterCode: normalizedCode, config: getDesktopMateConfig() };
  }

  const nextConfig = writeDesktopMateConfigFile({ selectedCharacterCode: normalizedCode });
  return {
    ok: true,
    selectedCharacterCode: nextConfig.selectedCharacterCode,
    restartMode: app.isPackaged ? "automatic" : "manual",
    config: { ...getDesktopMateConfig(), savedSelectedCharacterCode: nextConfig.selectedCharacterCode },
  };
}

function restartApp() {
  if (!app.isPackaged) {
    return {
      ok: false,
      reason: "manual-restart-required",
      restartMode: "manual",
    };
  }

  app.relaunch();
  app.exit(0);
  return { ok: true, restartMode: "automatic" };
}

const webcamPoseModelCandidates = [
  ["HealthModule", "posemodel.py"],
  ["WebcamModule", "posemodel.py"],
  ["webcam_inbeom", "posemodel.py"],
  ["webcam", "posemodel.py"],
  ["health-module", "posemodel.py"],
];

function getWebcamCandidatePaths() {
  const appRoot = app.getAppPath();
  const roots = [
    path.dirname(appRoot),
    path.resolve(process.cwd(), ".."),
    path.resolve(appRoot, "..", ".."),
    path.resolve(__dirname, "..", ".."),
  ];

  return [
    ...new Set(
      roots.flatMap((root) =>
        webcamPoseModelCandidates.map((segments) => path.resolve(root, ...segments)),
      ),
    ),
  ];
}

function parseWebcamArgs() {
  const value = process.env.DESKTOPMATE_WEBCAM_ARGS_JSON;
  if (!value) return [];

  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.every((arg) => typeof arg === "string")) {
      return parsed;
    }
  } catch {
    // Keep the launcher safe: paths with spaces should be passed through JSON.
  }

  return [];
}

function parseCommandLine(commandLine) {
  const args = [];
  let current = "";
  let quote = null;

  for (const char of commandLine.trim()) {
    if ((char === '"' || char === "'") && !quote) {
      quote = char;
      continue;
    }
    if (char === quote) {
      quote = null;
      continue;
    }
    if (char === " " && !quote) {
      if (current) {
        args.push(current);
        current = "";
      }
      continue;
    }
    current += char;
  }

  if (current) args.push(current);
  return args;
}

function resolveWebcamCommand() {
  // DESKTOPMATE_WEBCAM_COMMAND wins. Otherwise, keep the webcam module external and
  // scan known team-project launcher locations.
  const searchedPaths = getWebcamCandidatePaths();
  const envCommand = process.env.DESKTOPMATE_WEBCAM_COMMAND?.trim();
  const envCwd = process.env.DESKTOPMATE_WEBCAM_CWD?.trim();

  if (envCommand) {
    const [command, ...inlineArgs] = parseCommandLine(envCommand);
    if (!command) return null;

    return {
      command,
      args: [...inlineArgs, ...parseWebcamArgs()],
      cwd: envCwd || resolveWorkspacePath(),
      source: "env",
      searchedPaths,
    };
  }

  const detectedPath = searchedPaths.find((candidatePath) => fs.existsSync(candidatePath));
  if (!detectedPath) return { source: "not_found", searchedPaths };

  return {
    command: process.env.DESKTOPMATE_PYTHON_COMMAND?.trim() || "python",
    args: [detectedPath],
    cwd: path.dirname(detectedPath),
    source: "auto-detected",
    detectedPath,
    searchedPaths,
  };
}

function formatCommandForMessage(config) {
  return [config.command, ...config.args].join(" ");
}

function trimProcessOutput(output) {
  return output
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter(Boolean)
    .slice(-8)
    .join("\n")
    .slice(-1600);
}

function hasPythonImportError(output) {
  return /ModuleNotFoundError|ImportError|No module named ['"](?:cv2|mediapipe)['"]|No module named/i.test(output);
}

function buildWebcamFailureMessage(reason, stderr, stdout) {
  const output = trimProcessOutput([stderr, stdout].filter(Boolean).join("\n"));
  const hint = hasPythonImportError(output)
    ? "\n\n필요한 Python 패키지가 없을 수 있습니다. 웹캠 모듈을 실행하는 Python 환경에 opencv-python, mediapipe가 설치되어 있는지 확인해 주세요.\n예: python -m pip install opencv-python mediapipe"
    : "";
  const details = output ? `\n\n${output}` : "";
  return `${reason}${hint}${details}`;
}

function sendWebcamStatus(targetWebContents, payload) {
  if (!targetWebContents?.isDestroyed?.()) {
    targetWebContents.send("webcam:status", payload);
  }
}

function sendWebcamPreviewCommand(command) {
  const normalizedCommand = typeof command === "string" ? command.trim().toUpperCase() : "";
  if (normalizedCommand !== "SHOW" && normalizedCommand !== "HIDE") {
    return {
      ok: false,
      error: "지원하지 않는 카메라 화면 명령입니다.",
    };
  }

  if (!webcamProcess) {
    return {
      ok: false,
      error: "웹캠 모듈이 실행 중이 아닙니다.",
    };
  }

  try {
    const commandPath = resolveWebcamCommandPath();
    const tempPath = `${commandPath}.${process.pid}.tmp`;
    fs.mkdirSync(path.dirname(commandPath), { recursive: true });
    fs.writeFileSync(tempPath, normalizedCommand, "utf8");
    try {
      if (fs.existsSync(commandPath)) fs.unlinkSync(commandPath);
    } catch {
      // The webcam process may consume the previous command between the existence check and unlink.
    }
    fs.renameSync(tempPath, commandPath);
    return {
      ok: true,
      command: normalizedCommand,
      message: normalizedCommand === "SHOW" ? "카메라 화면을 표시했습니다." : "카메라 화면을 숨겼습니다.",
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "카메라 화면 명령을 전송하지 못했습니다.",
    };
  }
}

function stopWebcamModule(targetWebContents) {
  if (!webcamProcess) {
    return Promise.resolve({
      ok: false,
      status: "exited",
      message: "실행 중인 웹캠 모듈이 없습니다.",
    });
  }

  const child = webcamProcess;
  sendWebcamStatus(targetWebContents, {
    ok: true,
    status: "stopping",
    message: "웹캠 모듈 종료 중...",
  });

  return new Promise((resolve) => {
    let settled = false;
    let taskkillTimer = null;

    const settle = (payload) => {
      if (settled) return;
      settled = true;
      if (taskkillTimer) clearTimeout(taskkillTimer);
      sendWebcamStatus(targetWebContents, payload);
      resolve(payload);
    };

    child.once("close", () => {
      if (webcamProcess === child) {
        webcamProcess = null;
      }
      settle({
        ok: true,
        status: "exited",
        message: "웹캠 모듈이 종료되었습니다.",
      });
    });

    try {
      child.kill();
    } catch (error) {
      if (webcamProcess === child) {
        webcamProcess = null;
      }
      settle({
        ok: false,
        status: "failed",
        message: `웹캠 모듈 종료 실패: ${error.message}`,
      });
      return;
    }

    if (process.platform === "win32" && child.pid) {
      taskkillTimer = setTimeout(() => {
        if (settled) return;
        const killer = spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
          shell: false,
          stdio: "ignore",
          windowsHide: true,
        });
        killer.once("error", (error) => {
          settle({
            ok: false,
            status: "failed",
            message: `웹캠 모듈 강제 종료 실패: ${error.message}`,
          });
        });
        killer.once("close", () => {
          if (webcamProcess === child) {
            webcamProcess = null;
          }
          settle({
            ok: true,
            status: "exited",
            message: "웹캠 모듈이 종료되었습니다.",
          });
        });
      }, 1200);
      taskkillTimer.unref?.();
    }
  });
}

function launchWebcamModule(targetWebContents) {
  if (webcamProcess) {
    return Promise.resolve({
      ok: true,
      status: "running",
      message: "웹캠 모듈이 이미 실행 중입니다.",
    });
  }

  const config = resolveWebcamCommand();
  if (!config || config.source === "not_found") {
    return Promise.resolve({
      ok: false,
      status: "not_configured",
      message:
        "웹캠 실행 파일을 찾지 못했습니다. DESKTOPMATE_WEBCAM_COMMAND를 설정하거나, HealthModule/posemodel.py, WebcamModule/posemodel.py, webcam_inbeom/posemodel.py 위치를 확인해 주세요.",
      searchedPaths: config?.searchedPaths ?? getWebcamCandidatePaths(),
    });
  }
  if (!fs.existsSync(config.cwd)) {
    return Promise.resolve({
      ok: false,
      status: "missing_cwd",
      message: `웹캠 작업 폴더를 찾을 수 없습니다: ${config.cwd}`,
      cwd: config.cwd,
      searchedPaths: config.searchedPaths,
    });
  }

  return new Promise((resolve) => {
    let settled = false;
    let stderr = "";
    let stdout = "";
    const healthCheckMs = 2000;
    const settle = (payload) => {
      if (settled) return;
      settled = true;
      resolve(payload);
    };

    const appendOutput = (kind, chunk) => {
      const next = chunk.toString();
      if (kind === "stderr") {
        stderr = `${stderr}${next}`.slice(-5000);
      } else {
        stdout = `${stdout}${next}`.slice(-5000);
      }
    };

    try {
      const child = spawn(config.command, config.args, {
        cwd: config.cwd,
        shell: false,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: false,
      });

      webcamProcess = child;
      sendWebcamStatus(targetWebContents, {
        ok: true,
        status: "launching",
        message: "웹캠 모듈 실행 중...",
        cwd: config.cwd,
        detectedPath: config.detectedPath,
      });

      child.stdout?.on("data", (chunk) => appendOutput("stdout", chunk));
      child.stderr?.on("data", (chunk) => appendOutput("stderr", chunk));

      child.once("error", (error) => {
        webcamProcess = null;
        const payload = {
          ok: false,
          status: "failed",
          message: `웹캠 모듈 실행 실패: ${formatCommandForMessage(config)} (${error.message})`,
          cwd: config.cwd,
        };
        sendWebcamStatus(targetWebContents, payload);
        settle(payload);
      });

      child.once("close", (code, signal) => {
        webcamProcess = null;
        const exitedCleanly = code === 0;
        const reason = exitedCleanly
          ? "웹캠 모듈이 종료되었습니다."
          : "웹캠 모듈이 실행 직후 종료되었습니다. Python 라이브러리 또는 실행 환경을 확인해 주세요.";
        const payload = {
          ok: false,
          status: exitedCleanly ? "exited" : "failed",
          message: buildWebcamFailureMessage(
            signal ? `${reason} signal=${signal}` : `${reason} exit code=${code ?? "unknown"}`,
            stderr,
            stdout,
          ),
          cwd: config.cwd,
          detectedPath: config.detectedPath,
        };
        sendWebcamStatus(targetWebContents, payload);
        settle(payload);
      });

      child.once("spawn", () => {
        setTimeout(() => {
          if (settled || child.exitCode !== null || child.killed) return;
          const payload = {
            ok: true,
            status: "running",
            message:
              config.source === "auto-detected"
                ? `웹캠 모듈이 실행 중입니다: ${config.detectedPath}`
                : "환경변수 명령으로 웹캠 모듈이 실행 중입니다.",
            cwd: config.cwd,
            detectedPath: config.detectedPath,
          };
          sendWebcamStatus(targetWebContents, payload);
          settle(payload);
        }, healthCheckMs);
      });
    } catch (error) {
      webcamProcess = null;
      resolve({
        ok: false,
        status: "failed",
        message: `웹캠 모듈 실행 실패: ${formatCommandForMessage(config)} (${error.message})`,
        cwd: config.cwd,
      });
    }
  });
}

function isMateEventPayload(payload) {
  return Boolean(
    payload &&
      typeof payload === "object" &&
      !Array.isArray(payload) &&
      typeof payload.eventType === "string" &&
      payload.eventType.trim(),
  );
}

class FileEventAdapter {
  constructor(filePath, onPayload) {
    this.filePath = filePath;
    this.onPayload = onPayload;
    this.offset = 0;
    this.pending = "";
    this.timer = null;
    this.pollMs = 500;
    this.isReading = false;
  }

  start() {
    this.ensureFile();
    this.offset = fs.statSync(this.filePath).size;
    this.timer = setInterval(() => this.readNewLines(), this.pollMs);
    this.timer.unref?.();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  ensureFile() {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    if (!fs.existsSync(this.filePath)) fs.writeFileSync(this.filePath, "");
  }

  readNewLines() {
    if (this.isReading) return;
    this.isReading = true;

    try {
      this.ensureFile();
      const { size } = fs.statSync(this.filePath);
      if (size < this.offset) {
        this.offset = 0;
        this.pending = "";
      }
      if (size === this.offset) return;

      const chunk = fs.readFileSync(this.filePath).subarray(this.offset, size).toString("utf8");
      this.offset = size;
      this.consume(chunk);
    } catch (error) {
      console.warn("[FileEventAdapter] Failed to read mate event file.", error);
    } finally {
      this.isReading = false;
    }
  }

  consume(chunk) {
    const lines = `${this.pending}${chunk}`.split(/\r?\n/);
    this.pending = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      try {
        const payload = JSON.parse(trimmed);
        if (isMateEventPayload(payload)) {
          this.onPayload(payload);
        } else {
          console.warn("[FileEventAdapter] Skipped invalid mate event payload.", payload);
        }
      } catch (error) {
        console.warn("[FileEventAdapter] Failed to parse JSONL event.", error);
      }
    }
  }
}

function sendMateEvent(payload) {
  if (payload?.eventType === "ai_chat_response" || payload?.eventType === "ai_connection_failed") {
    const requestId = payload?.context?.requestId;
    if (typeof requestId === "string" && requestId.trim()) {
      console.info("[AI Chat] response received", {
        requestId,
        source: payload.source,
      });
    } else {
      console.warn("[AI Chat] response event is missing requestId", {
        eventType: payload.eventType,
        source: payload.source,
      });
    }
  }
  if (!mateWindow || mateWindow.isDestroyed()) return;
  mateWindow.webContents.send("mate:event", payload);
}

function startFileEventAdapter() {
  if (fileEventAdapter) fileEventAdapter.stop();
  fileEventAdapter = new FileEventAdapter(resolveEventBridgePath(), sendMateEvent);
  fileEventAdapter.start();
}

function floorY(display) {
  return Math.round(
    display.workArea.y +
      display.workArea.height -
      floorGap -
      mateVisualRect.top -
      mateVisualRect.height,
  );
}

function roundBoundsPosition(bounds) {
  return {
    ...bounds,
    x: Math.round(bounds.x),
    y: Math.round(bounds.y),
    ...mateWindowSize,
  };
}

function setMateBounds(bounds) {
  if (!mateWindow || mateWindow.isDestroyed()) return;
  mateWindow.setBounds(roundBoundsPosition(bounds));
}

function getVisualDisplay(windowX, windowY) {
  return screen.getDisplayNearestPoint({
    x: Math.round(windowX + mateVisualRect.left),
    y: Math.round(windowY + mateVisualRect.top),
  });
}

function getPointDisplay(point) {
  return screen.getDisplayNearestPoint({
    x: Math.round(point.x),
    y: Math.round(point.y),
  });
}

function updateMateVisualRect(rect) {
  mateVisualRect = {
    left: Math.round(rect.left),
    top: Math.round(rect.top),
    width: Math.max(1, Math.round(rect.width)),
    height: Math.max(1, Math.round(rect.height)),
  };
  if (rect.windowSize) {
    mateWindowSize = {
      width: Math.max(minMateWindowSize.width, Math.round(rect.windowSize.width)),
      height: Math.max(minMateWindowSize.height, Math.round(rect.windowSize.height)),
    };
  }
}

function getVisualEdges(windowX, windowY) {
  return {
    visualLeft: Math.round(windowX + mateVisualRect.left),
    visualRight: Math.round(windowX + mateVisualRect.left + mateVisualRect.width),
    visualTop: Math.round(windowY + mateVisualRect.top),
    visualBottom: Math.round(windowY + mateVisualRect.top + mateVisualRect.height),
  };
}

function getPointerDipPoint() {
  const point = screen.getCursorScreenPoint();
  return {
    x: Math.round(point.x),
    y: Math.round(point.y),
  };
}

function boundsForDisplay(display) {
  return {
    display,
    minX: Math.round(display.workArea.x - mateVisualRect.left),
    maxX: Math.round(display.workArea.x + display.workArea.width - mateVisualRect.left - mateVisualRect.width),
    minY: Math.round(display.workArea.y - mateVisualRect.top),
    floorY: floorY(display),
  };
}

function boundsForCurrentDisplay(bounds) {
  return boundsForDisplay(getVisualDisplay(bounds.x, bounds.y));
}

function clampToDisplay(x, y, display = getVisualDisplay(x, y)) {
  const { workArea } = display;
  const minWindowX = Math.round(workArea.x - mateVisualRect.left);
  const maxWindowX = Math.round(workArea.x + workArea.width - mateVisualRect.left - mateVisualRect.width);
  const minWindowY = Math.round(workArea.y - mateVisualRect.top);
  const maxWindowY = floorY(display);
  const workAreaRight = Math.round(workArea.x + workArea.width);
  const workAreaBottom = Math.round(workArea.y + workArea.height - floorGap);

  let clampedX = Math.round(Math.min(Math.max(x, minWindowX), maxWindowX));
  let clampedY = Math.round(Math.min(Math.max(y, minWindowY), maxWindowY));
  let edges = getVisualEdges(clampedX, clampedY);

  if (edges.visualRight > workAreaRight) {
    clampedX = Math.round(clampedX - (edges.visualRight - workAreaRight));
  }
  if (edges.visualLeft < workArea.x) {
    clampedX = Math.round(clampedX + (workArea.x - edges.visualLeft));
  }
  if (edges.visualBottom > workAreaBottom) {
    clampedY = Math.round(clampedY - (edges.visualBottom - workAreaBottom));
  }
  if (edges.visualTop < workArea.y) {
    clampedY = Math.round(clampedY + (workArea.y - edges.visualTop));
  }

  clampedX = Math.round(Math.min(Math.max(clampedX, minWindowX), maxWindowX));
  clampedY = Math.round(Math.min(Math.max(clampedY, minWindowY), maxWindowY));
  edges = getVisualEdges(clampedX, clampedY);

  return {
    x: clampedX,
    y: clampedY,
    display,
    edges,
    workAreaRight,
    workAreaBottom,
  };
}

function normalizeMateWindowAfterDisplayMetricsChange(changedMetrics) {
  if (!mateWindow || mateWindow.isDestroyed()) return;

  const bounds = mateWindow.getBounds();
  const display = getVisualDisplay(bounds.x, bounds.y);
  const clamped = clampToDisplay(bounds.x, bounds.y, display);

  dragOffset = null;
  mate.velocityY = 0;
  setMateBounds({ ...bounds, x: clamped.x, y: clamped.y });
}

function scheduleDisplayMetricsNormalization(changedMetrics) {
  if (displayMetricsTimer) clearTimeout(displayMetricsTimer);
  displayMetricsTimer = setTimeout(() => {
    displayMetricsTimer = null;
    normalizeMateWindowAfterDisplayMetricsChange(changedMetrics);
  }, 120);
}

function randomBetween(min, max) {
  return Math.floor(min + Math.random() * (max - min));
}

function getDurationRange(state) {
  return autoBehaviorDurations[state] ?? autoBehaviorDurations.idle;
}

function randomDurationForState(state) {
  const [min, max] = getDurationRange(state);
  return randomBetween(min, max);
}

function getAvailableAutoBehaviorWeights() {
  return Object.fromEntries(
    Object.entries(idleBehaviorWeights).filter(([state]) => state === "idle" || state === "walk" || isManifestAnimationEnabled(state)),
  );
}

function chooseWeightedState(weights) {
  const total = Object.values(weights).reduce((sum, weight) => sum + Math.max(0, weight), 0);
  if (total <= 0) return "idle";

  let roll = Math.random() * total;
  for (const [state, weight] of Object.entries(weights)) {
    roll -= Math.max(0, weight);
    if (roll <= 0) return state;
  }
  return "idle";
}

function chooseAutoBehaviorState() {
  const weights = getAvailableAutoBehaviorWeights();
  if (mate.previousAutoAction === "walk" && typeof weights.walk === "number") {
    weights.walk = Math.max(1, weights.walk * 0.5);
  }
  return chooseWeightedState(weights);
}

function chooseWalkDirection(bounds, limits) {
  const leftSpace = Math.max(0, bounds.x - limits.minX);
  const rightSpace = Math.max(0, limits.maxX - bounds.x);
  if (leftSpace < walkEdgeMarginPx && rightSpace >= leftSpace) return 1;
  if (rightSpace < walkEdgeMarginPx && leftSpace > rightSpace) return -1;

  const previousDirection = mate.direction;
  if (Math.random() < 0.6) return previousDirection === 1 ? -1 : 1;
  return previousDirection;
}

function createWalkAction(durationMs) {
  if (!mateWindow || mateWindow.isDestroyed()) return null;
  const bounds = mateWindow.getBounds();
  const limits = boundsForCurrentDisplay(bounds);
  if (limits.maxX - limits.minX < 4) return null;

  const direction = chooseWalkDirection(bounds, limits);
  const nextX = Math.round(bounds.x + direction * 2);
  if (nextX >= limits.maxX || nextX <= limits.minX) return null;

  return {
    direction,
    plan: {
      type: "walk",
      startedAt: Date.now(),
      durationMs: Math.max(1, durationMs),
      maxDistancePx: randomBetween(walkDistanceRangePx[0], walkDistanceRangePx[1]),
      startX: bounds.x,
    },
  };
}

function startWalkPlan(durationMs) {
  const walkAction = createWalkAction(durationMs);
  if (!walkAction) {
    clearAutoAction();
    return false;
  }

  mate.direction = walkAction.direction;
  mate.autoAction = walkAction.plan;
  return true;
}

function clearAutoAction() {
  mate.autoAction = null;
}

function chooseLandingState() {
  return "landing";
}

function clearPresenceTimers() {
  if (presenceReturnTimer) {
    clearTimeout(presenceReturnTimer);
    presenceReturnTimer = null;
  }
  if (presenceWakeTimer) {
    clearTimeout(presenceWakeTimer);
    presenceWakeTimer = null;
  }
}

function isPresenceBlockingAutoBehavior() {
  return mate.presenceMode !== "normal";
}

function applyPresenceState() {
  if (mate.state === "drag" || mate.state === "fall") return;
  if (mate.presenceMode === "user_absent" || mate.presenceMode === "return_wait") {
    if (mate.state !== "sleepy_no_face") enterState("sleepy_no_face", 60 * 60 * 1000, { force: true });
    return;
  }
  if (mate.presenceMode === "waking_up") {
    if (mate.state !== "wake_up") enterState("wake_up", wakeUpMs, { force: true });
  }
}

function setPresenceMode(mode) {
  if (mode === "user_absent") {
    clearPresenceTimers();
    mate.presenceMode = "user_absent";
    mate.autoMovementPausedUntil = 0;
    applyPresenceState();
    return;
  }

  if (mode === "return_wait") {
    clearPresenceTimers();
    mate.presenceMode = "return_wait";
    mate.autoMovementPausedUntil = 0;
    applyPresenceState();
    presenceReturnTimer = setTimeout(() => {
      setPresenceMode("waking_up");
    }, returnWaitMs);
    return;
  }

  if (mode === "waking_up") {
    if (mate.presenceMode !== "waking_up") clearPresenceTimers();
    mate.presenceMode = "waking_up";
    mate.autoMovementPausedUntil = 0;
    applyPresenceState();
    presenceWakeTimer = setTimeout(() => {
      setPresenceMode("normal");
    }, wakeUpMs);
    return;
  }

  clearPresenceTimers();
  mate.presenceMode = "normal";
  mate.autoMovementPausedUntil = 0;
  if (mate.state !== "drag" && mate.state !== "fall") {
    enterState("idle", randomDurationForState("idle"), { force: true });
  }
}

function enterState(state, durationMs, options = {}) {
  if (
    !options.force &&
    ((mate.state === "drag" && state !== "drag" && state !== "fall") || (mate.state === "fall" && state !== "fall"))
  ) {
    return false;
  }

  if (
    (state === "crawl-wall-left" || state === "crawl-wall-right" || state === "cling-wall") &&
    !canUseWallActions()
  ) {
    state = "idle";
  }

  if (state === "walk" && !startWalkPlan(durationMs)) {
    state = "idle";
    durationMs = randomDurationForState("idle");
  }

  if (mate.state !== "talk") mate.previousState = mate.state;
  if (mate.state !== state && mate.state !== "drag" && mate.state !== "fall") {
    mate.previousAutoAction = mate.state;
  }
  mate.state = state;
  mate.stateUntil = Date.now() + durationMs;

  if (state !== "walk") {
    clearAutoAction();
  }

  if (
    state === "walk" ||
    state === "idle" ||
    state === "sit" ||
    state === "kira" ||
    state === "sleepy_no_face" ||
    state === "wake_up" ||
    state === "landing"
  ) {
    mate.surfaceType = "floor";
  }

  if (state === "crawl-wall-left") {
    mate.surfaceType = "wall-left";
    mate.direction = 1;
    mate.wallDirection = Math.random() < 0.5 ? -1 : 1;
  }

  if (state === "crawl-wall-right") {
    mate.surfaceType = "wall-right";
    mate.direction = -1;
    mate.wallDirection = Math.random() < 0.5 ? -1 : 1;
  }

  if (state === "cling-wall") {
    mate.wallDirection = 0;
  }

  if (state === "fall") {
    mate.surfaceType = "floor";
    mate.velocityY = 0;
  }

  broadcastSnapshot();
  return true;
}

function snapshot() {
  return {
    state: mate.state,
    direction: mate.direction,
    surfaceType: mate.surfaceType,
  };
}

function broadcastSnapshot() {
  if (!mateWindow || mateWindow.isDestroyed()) return;
  mateWindow.webContents.send("mate:snapshot", snapshot());
}

function createMateWindow() {
  const display = screen.getPrimaryDisplay();
  const startX = Math.round(display.workArea.x + 80);
  const startY = floorY(display);

  mateWindow = new BrowserWindow({
    ...mateWindowSize,
    x: startX,
    y: startY,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mateWindow.setAlwaysOnTop(true, "screen-saver");
  mateWindow.loadURL(rendererUrl("mate"));
  mateWindow.webContents.once("did-finish-load", () => {
    broadcastSnapshot();
  });
  startBehaviorLoop();
}

function createSettingsWindow() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }

  settingsWindow = new BrowserWindow({
    width: 1080,
    height: 780,
    minWidth: 760,
    minHeight: 560,
    title: "Desktop Mate Settings",
    backgroundColor: "#091013",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  settingsWindow.loadURL(rendererUrl("settings"));
  settingsWindow.on("closed", () => {
    settingsWindow = null;
  });
}

function tickWalk(bounds, limits) {
  mate.velocityY = 0;
  if (!mate.autoAction || mate.autoAction.type !== "walk") {
    const remainingDurationMs = Math.max(0, mate.stateUntil - Date.now()) || randomDurationForState("walk");
    if (!startWalkPlan(remainingDurationMs)) {
      enterState("idle", randomDurationForState("idle"));
      return;
    }
  }

  const walkAction = mate.autoAction;
  let x = Math.round(bounds.x + mate.direction * 2);
  const y = limits.floorY;

  if (x >= limits.maxX) {
    x = limits.maxX;
    setMateBounds({ ...bounds, x, y });
    enterState("idle", randomDurationForState("idle"));
    return;
  }

  if (x <= limits.minX) {
    x = limits.minX;
    setMateBounds({ ...bounds, x, y });
    enterState("idle", randomDurationForState("idle"));
    return;
  }

  if (walkAction) {
    const elapsedMs = Date.now() - walkAction.startedAt;
    const distancePx = Math.abs(x - walkAction.startX);
    if (elapsedMs >= walkAction.durationMs || distancePx >= walkAction.maxDistancePx) {
      setMateBounds({ ...bounds, x, y });
      const nextState = chooseAutoBehaviorState();
      enterState(nextState, randomDurationForState(nextState));
      return;
    }
  }

  setMateBounds({ ...bounds, x, y });
}

function tickWall(bounds, limits) {
  if (!canUseWallActions()) {
    mate.velocityY = 0;
    enterState("idle", randomDurationForState("idle"));
    setMateBounds({ ...bounds, y: limits.floorY });
    return;
  }

  const onLeft = mate.state === "crawl-wall-left";
  const x = onLeft ? limits.minX : limits.maxX;
  let y = Math.round(bounds.y + mate.wallDirection * 1.6);

  if (y <= limits.minY + 24) {
    y = limits.minY + 24;
    mate.wallDirection = 1;
  }

  if (y >= limits.floorY - 36) {
    y = limits.floorY - 36;
    mate.wallDirection = -1;
  }

  setMateBounds({ ...bounds, x, y });
}

function tickFall(bounds, limits) {
  mate.velocityY = Math.min(mate.velocityY + gravity, 30);
  const nextY = Math.round(bounds.y + mate.velocityY);

  if (nextY >= limits.floorY) {
    mate.velocityY = 0;
    setMateBounds({ ...bounds, y: limits.floorY });
    if (mate.presenceMode === "user_absent" || mate.presenceMode === "return_wait") {
      enterState("sleepy_no_face", 60 * 60 * 1000, { force: true, reason: "fall-landing-presence" });
      return;
    }
    if (mate.presenceMode === "waking_up") {
      enterState("wake_up", wakeUpMs, { force: true, reason: "fall-landing-presence" });
      return;
    }
    enterState(chooseLandingState(), randomBetween(1800, 7000), { force: true, reason: "fall-landing" });
    return;
  }

  setMateBounds({ ...bounds, y: nextY });
}

function advanceTimedState(bounds, limits) {
  if (isPresenceBlockingAutoBehavior()) {
    applyPresenceState();
    if (mate.state !== "focus" && mate.state !== "drag" && mate.state !== "fall") {
      mate.velocityY = 0;
      setMateBounds({ ...bounds, y: limits.floorY });
    }
    return;
  }

  if (isAutoMovementPaused()) {
    if (mate.state === "drag" || mate.state === "fall") {
      return;
    }
    if (mate.state !== "focus") {
      mate.velocityY = 0;
      setMateBounds({ ...bounds, y: limits.floorY });
    }
    return;
  }

  if (Date.now() < mate.stateUntil) return;

  if (mate.state === "idle" || mate.state === "sit" || mate.state === "kira" || mate.state === "landing") {
    const nextState = chooseAutoBehaviorState();
    enterState(nextState, randomDurationForState(nextState));
    return;
  }

  if (mate.state === "walk") {
    const nextState = chooseAutoBehaviorState();
    enterState(nextState, randomDurationForState(nextState));
    return;
  }

  if (mate.state === "crawl-wall-left" || mate.state === "crawl-wall-right") {
    if (!canUseWallActions()) {
      enterState("idle", randomDurationForState("idle"));
      return;
    }
    enterState(Math.random() < 0.5 ? "cling-wall" : "fall", randomBetween(1200, 2600));
    return;
  }

  if (mate.state === "cling-wall") {
    if (!canUseWallActions()) {
      enterState("idle", randomDurationForState("idle"));
      return;
    }
    const crawlState = mate.surfaceType === "wall-left" ? "crawl-wall-left" : "crawl-wall-right";
    enterState(Math.random() < 0.42 ? crawlState : "fall", randomBetween(2200, 5200));
    return;
  }

  if (mate.state === "talk") {
    enterState("idle", randomDurationForState("idle"));
  }

  if (mate.state === "focus") {
    mate.velocityY = 0;
    setMateBounds({ ...bounds, y: Math.min(bounds.y, limits.floorY) });
  }
}

function startBehaviorLoop() {
  if (behaviorTimer) clearInterval(behaviorTimer);
  behaviorTimer = setInterval(() => {
    if (!mateWindow || mateWindow.isDestroyed() || dragOffset) return;

    const bounds = mateWindow.getBounds();
    const limits = boundsForCurrentDisplay(bounds);

    advanceTimedState(bounds, limits);

    const nextBounds = mateWindow.getBounds();
    const nextLimits = boundsForCurrentDisplay(nextBounds);

    const autoMovementPaused = isAutoMovementPaused();
    if (mate.state === "walk" && !autoMovementPaused) tickWalk(nextBounds, nextLimits);
    if (
      mate.state === "idle" ||
      mate.state === "sit" ||
      mate.state === "kira" ||
      mate.state === "sleepy_no_face" ||
      mate.state === "wake_up" ||
      mate.state === "landing" ||
      mate.state === "talk" ||
      mate.state === "focus"
    ) {
      mate.velocityY = 0;
      setMateBounds({ ...nextBounds, y: nextLimits.floorY });
    }
    if ((mate.state === "crawl-wall-left" || mate.state === "crawl-wall-right") && !autoMovementPaused) {
      tickWall(nextBounds, nextLimits);
    }
    if (mate.state === "fall") tickFall(nextBounds, nextLimits);
  }, tickMs);
}

ipcMain.on("mate:start-drag", (event, point) => {
  if (!mateWindow || event.sender !== mateWindow.webContents) return;
  const bounds = mateWindow.getBounds();
  const pointerDip = getPointerDipPoint();
  if (point.mateRect) {
    updateMateVisualRect(point.mateRect);
  }
  dragOffset = {
    x: pointerDip.x - bounds.x - mateVisualRect.left,
    y: pointerDip.y - bounds.y - mateVisualRect.top,
    display: getPointDisplay(pointerDip),
  };
  mate.autoMovementPausedUntil = 0;
  mate.velocityY = 0;
  mate.surfaceType = "floor";
  enterState("drag", 60 * 60 * 1000);
});

ipcMain.on("mate:drag-to", (event, point) => {
  if (!mateWindow || event.sender !== mateWindow.webContents || !dragOffset) return;
  const bounds = mateWindow.getBounds();
  const pointerDip = getPointerDipPoint();
  const nextX = pointerDip.x - dragOffset.x - mateVisualRect.left;
  const nextY = pointerDip.y - dragOffset.y - mateVisualRect.top;
  const display = dragOffset.display ?? getPointDisplay(pointerDip);
  const clamped = clampToDisplay(nextX, nextY, display);

  setMateBounds({ ...bounds, x: clamped.x, y: clamped.y });
});

ipcMain.on("mate:end-drag", (event) => {
  if (!mateWindow || event.sender !== mateWindow.webContents) return;
  const bounds = mateWindow.getBounds();
  const display = dragOffset?.display ?? getVisualDisplay(bounds.x, bounds.y);
  const clamped = clampToDisplay(bounds.x, bounds.y, display);
  const limits = boundsForDisplay(display);

  setMateBounds({ ...bounds, x: clamped.x, y: clamped.y });
  dragOffset = null;
  mate.velocityY = 0;
  if (clamped.y < limits.floorY) {
    enterState("fall", 10000, { reason: "drag-release" });
  } else {
    if (mate.presenceMode === "user_absent" || mate.presenceMode === "return_wait") {
      enterState("sleepy_no_face", 60 * 60 * 1000, { force: true, reason: "drag-release-on-floor-presence" });
    } else if (mate.presenceMode === "waking_up") {
      enterState("wake_up", wakeUpMs, { force: true, reason: "drag-release-on-floor-presence" });
    } else {
      enterState(chooseLandingState(), randomDurationForState("landing"), { force: true, reason: "drag-release-on-floor" });
    }
  }
});

ipcMain.on("mate:cancel-drag", (event) => {
  if (!mateWindow || event.sender !== mateWindow.webContents) return;
  const bounds = mateWindow.getBounds();
  const display = dragOffset?.display ?? getVisualDisplay(bounds.x, bounds.y);
  const clamped = clampToDisplay(bounds.x, bounds.y, display);

  setMateBounds({ ...bounds, x: clamped.x, y: clamped.y });
  dragOffset = null;
  mate.velocityY = 0;
  if (mate.presenceMode === "user_absent" || mate.presenceMode === "return_wait") {
    enterState("sleepy_no_face", 60 * 60 * 1000, { force: true, reason: "drag-cancel-presence" });
  } else if (mate.presenceMode === "waking_up") {
    enterState("wake_up", wakeUpMs, { force: true, reason: "drag-cancel-presence" });
  } else {
    enterState("idle", randomDurationForState("idle"), { force: true, reason: "drag-cancel" });
  }
});

ipcMain.on("mate:update-layout", (event, rect) => {
  if (!mateWindow || event.sender !== mateWindow.webContents) return;
  updateMateVisualRect(rect);
  if (
    mate.state === "walk" ||
    mate.state === "idle" ||
    mate.state === "sit" ||
    mate.state === "kira" ||
    mate.state === "sleepy_no_face" ||
    mate.state === "wake_up" ||
    mate.state === "talk" ||
    mate.state === "focus"
  ) {
    const bounds = mateWindow.getBounds();
    const limits = boundsForCurrentDisplay(bounds);
    mate.velocityY = 0;
    setMateBounds({ ...bounds, y: limits.floorY });
  }
});

ipcMain.on("mate:set-focus", (_event, enabled) => {
  mate.focusMode = enabled;
  if (enabled) {
    clearPresenceTimers();
    mate.presenceMode = "normal";
    mate.autoMovementPausedUntil = 0;
    enterState("focus", 60 * 60 * 1000);
  } else {
    enterState("idle", randomDurationForState("idle"));
  }
});

ipcMain.on("mate:set-interaction", (event, payload) => {
  if (!mateWindow || event.sender !== mateWindow.webContents || mate.focusMode) return;
  if (payload.state !== "talk") return;
  if (interactionTimer) clearTimeout(interactionTimer);
  enterState("talk", payload.durationMs ?? 1600);
  interactionTimer = setTimeout(() => {
    if (!mate.focusMode && mate.state === "talk") enterState("idle", randomDurationForState("idle"));
  }, payload.durationMs ?? 1600);
});

ipcMain.on("mate:hold-reaction", (event, payload) => {
  if (!mateWindow || event.sender !== mateWindow.webContents || mate.focusMode) return;
  const durationMs = typeof payload?.durationMs === "number" ? payload.durationMs : 2200;
  pauseAutoMovement(durationMs);
});

ipcMain.on("mate:set-presence", (event, payload) => {
  if (!mateWindow || event.sender !== mateWindow.webContents || mate.focusMode) return;
  const mode = payload?.mode;
  if (mode !== "normal" && mode !== "user_absent" && mode !== "return_wait" && mode !== "waking_up") return;
  setPresenceMode(mode);
});

ipcMain.on("settings:open", () => createSettingsWindow());

ipcMain.handle("webcam:launch", (event) => launchWebcamModule(event.sender));
ipcMain.handle("webcam:stop", (event) => stopWebcamModule(event.sender));
ipcMain.handle("webcam:preview-show", () => sendWebcamPreviewCommand("SHOW"));
ipcMain.handle("webcam:preview-hide", () => sendWebcamPreviewCommand("HIDE"));
ipcMain.handle("dialogue-db:load", (_event, options) => readDialogueDatabase(options));
ipcMain.handle("ai-chat:send-request", (_event, payload) => appendAiChatRequest(payload));
ipcMain.handle("desktopmate:get-config", () => getDesktopMateConfig());
ipcMain.handle("desktopmate:list-characters", () => listCharacters());
ipcMain.handle("desktopmate:set-selected-character", (_event, characterCode) => setSelectedCharacter(characterCode));
ipcMain.handle("desktopmate:restart-app", () => restartApp());

app.whenReady().then(() => {
  createMateWindow();
  createSettingsWindow();
  startFileEventAdapter();
  screen.on("display-metrics-changed", (_event, _display, changedMetrics) => {
    if (!changedMetrics.some((metric) => metric === "bounds" || metric === "workArea" || metric === "scaleFactor")) {
      return;
    }
    scheduleDisplayMetricsNormalization(changedMetrics);
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMateWindow();
      createSettingsWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (behaviorTimer) clearInterval(behaviorTimer);
  if (interactionTimer) clearTimeout(interactionTimer);
  if (displayMetricsTimer) clearTimeout(displayMetricsTimer);
  if (fileEventAdapter) fileEventAdapter.stop();
  if (process.platform !== "darwin") app.quit();
});
