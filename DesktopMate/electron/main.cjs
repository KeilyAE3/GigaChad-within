const { app, BrowserWindow, ipcMain, screen } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const mateWindowSize = { width: 260, height: 240 };
const floorGap = 18;
const tickMs = 45;
const gravity = 2.4;

let mateWindow;
let settingsWindow;
let behaviorTimer;
let fileEventAdapter;
let dragOffset = null;
let interactionTimer = null;
let mateVisualRect = {
  left: 124,
  top: 114,
  width: 112,
  height: 112,
};

const mate = {
  state: "walk",
  previousState: "walk",
  direction: 1,
  surfaceType: "floor",
  velocityY: 0,
  wallDirection: -1,
  stateUntil: Date.now() + 9000,
  focusMode: false,
};

function rendererUrl(windowName) {
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) return `${devServerUrl}?window=${windowName}`;

  const indexPath = path.join(app.getAppPath(), "dist", "index.html");
  return `${pathToFileURL(indexPath).toString()}?window=${windowName}`;
}

function resolveEventBridgePath() {
  const appRoot = app.getAppPath();
  const bridgeDirCandidates = [
    path.join(path.dirname(appRoot), "event-bridge"),
    path.resolve(process.cwd(), "..", "event-bridge"),
  ];
  const existingBridgeDir = bridgeDirCandidates.find((candidate) => fs.existsSync(candidate));
  const bridgeDir = existingBridgeDir ?? bridgeDirCandidates[0];

  return path.join(bridgeDir, "mate-events.jsonl");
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
  if (!mateWindow || mateWindow.isDestroyed()) return;
  mateWindow.webContents.send("mate:event", payload);
}

function startFileEventAdapter() {
  if (fileEventAdapter) fileEventAdapter.stop();
  fileEventAdapter = new FileEventAdapter(resolveEventBridgePath(), sendMateEvent);
  fileEventAdapter.start();
}

function visualBottomOffset() {
  return mateVisualRect.top + mateVisualRect.height;
}

function floorY(display) {
  return display.workArea.y + display.workArea.height - visualBottomOffset() - floorGap;
}

function boundsForCurrentDisplay(bounds) {
  const display = screen.getDisplayNearestPoint({
    x: bounds.x + mateVisualRect.left,
    y: bounds.y + mateVisualRect.top,
  });
  return {
    display,
    minX: display.workArea.x - mateVisualRect.left,
    maxX: display.workArea.x + display.workArea.width - mateVisualRect.left - mateVisualRect.width,
    minY: display.workArea.y,
    floorY: floorY(display),
  };
}

function clampToDisplay(x, y) {
  const display = screen.getDisplayNearestPoint({
    x: x + mateVisualRect.left,
    y: y + mateVisualRect.top,
  });
  const { workArea } = display;
  return {
    x: Math.min(Math.max(x, workArea.x - mateVisualRect.left), workArea.x + workArea.width - mateVisualRect.left - mateVisualRect.width),
    y: Math.min(Math.max(y, workArea.y), floorY(display)),
  };
}

function randomBetween(min, max) {
  return Math.floor(min + Math.random() * (max - min));
}

function chooseFloorState() {
  const roll = Math.random();
  if (roll < 0.18) return "sit";
  if (roll < 0.28) return "idle";
  return "walk";
}

function enterState(state, durationMs) {
  if (mate.state !== "talk") mate.previousState = mate.state;
  mate.state = state;
  mate.stateUntil = Date.now() + durationMs;

  if (state === "walk" || state === "idle" || state === "sit") {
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
  const startX = display.workArea.x + 80;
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
  mateWindow.webContents.once("did-finish-load", broadcastSnapshot);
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
  let x = bounds.x + mate.direction * 2;
  const y = limits.floorY;
  const previousDirection = mate.direction;

  if (x >= limits.maxX) {
    x = limits.maxX;
    if (Math.random() < 0.58) enterState("crawl-wall-right", randomBetween(3200, 7200));
    else mate.direction = -1;
  }

  if (x <= limits.minX) {
    x = limits.minX;
    if (Math.random() < 0.58) enterState("crawl-wall-left", randomBetween(3200, 7200));
    else mate.direction = 1;
  }

  if (previousDirection !== mate.direction) broadcastSnapshot();
  mateWindow.setBounds({ ...bounds, x, y });
}

function tickWall(bounds, limits) {
  const onLeft = mate.state === "crawl-wall-left";
  const x = onLeft ? limits.minX : limits.maxX;
  let y = bounds.y + mate.wallDirection * 1.6;

  if (y <= limits.minY + 24) {
    y = limits.minY + 24;
    mate.wallDirection = 1;
  }

  if (y >= limits.floorY - 36) {
    y = limits.floorY - 36;
    mate.wallDirection = -1;
  }

  mateWindow.setBounds({ ...bounds, x, y });
}

function tickFall(bounds, limits) {
  mate.velocityY = Math.min(mate.velocityY + gravity, 30);
  const y = Math.min(bounds.y + mate.velocityY, limits.floorY);
  mateWindow.setBounds({ ...bounds, y });

  if (y >= limits.floorY) {
    mate.velocityY = 0;
    enterState(chooseFloorState(), randomBetween(1800, 7000));
  }
}

function advanceTimedState(bounds, limits) {
  if (Date.now() < mate.stateUntil) return;

  if (mate.state === "idle" || mate.state === "sit") {
    enterState("walk", randomBetween(6500, 13000));
    return;
  }

  if (mate.state === "walk") {
    enterState(chooseFloorState(), randomBetween(1600, 5200));
    return;
  }

  if (mate.state === "crawl-wall-left" || mate.state === "crawl-wall-right") {
    enterState(Math.random() < 0.5 ? "cling-wall" : "fall", randomBetween(1200, 2600));
    return;
  }

  if (mate.state === "cling-wall") {
    const crawlState = mate.surfaceType === "wall-left" ? "crawl-wall-left" : "crawl-wall-right";
    enterState(Math.random() < 0.42 ? crawlState : "fall", randomBetween(2200, 5200));
    return;
  }

  if (mate.state === "talk") {
    enterState(mate.previousState || "walk", randomBetween(2400, 7000));
  }

  if (mate.state === "focus") {
    mateWindow.setBounds({ ...bounds, y: Math.min(bounds.y, limits.floorY) });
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

    if (mate.state === "walk") tickWalk(nextBounds, nextLimits);
    if (mate.state === "idle" || mate.state === "sit" || mate.state === "talk" || mate.state === "focus") {
      mateWindow.setBounds({ ...nextBounds, y: nextLimits.floorY });
    }
    if (mate.state === "crawl-wall-left" || mate.state === "crawl-wall-right") tickWall(nextBounds, nextLimits);
    if (mate.state === "fall") tickFall(nextBounds, nextLimits);
  }, tickMs);
}

ipcMain.on("mate:start-drag", (event, point) => {
  if (!mateWindow || event.sender !== mateWindow.webContents) return;
  const bounds = mateWindow.getBounds();
  if (point.mateRect) {
    mateVisualRect = {
      left: point.mateRect.left,
      top: point.mateRect.top,
      width: point.mateRect.width,
      height: point.mateRect.height,
    };
  }
  dragOffset = {
    x: point.screenX - bounds.x - mateVisualRect.left,
    y: point.screenY - bounds.y - mateVisualRect.top,
  };
  enterState("drag", 60 * 60 * 1000);
});

ipcMain.on("mate:drag-to", (event, point) => {
  if (!mateWindow || event.sender !== mateWindow.webContents || !dragOffset) return;
  const next = clampToDisplay(
    point.screenX - dragOffset.x - mateVisualRect.left,
    point.screenY - dragOffset.y - mateVisualRect.top,
  );
  mateWindow.setBounds({ ...mateWindow.getBounds(), ...next });
});

ipcMain.on("mate:end-drag", (event) => {
  if (!mateWindow || event.sender !== mateWindow.webContents) return;
  dragOffset = null;
  mate.velocityY = 0;
  enterState("fall", 10000);
});

ipcMain.on("mate:update-layout", (event, rect) => {
  if (!mateWindow || event.sender !== mateWindow.webContents) return;
  mateVisualRect = {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
  };
  if (mate.state === "walk" || mate.state === "idle" || mate.state === "sit" || mate.state === "talk" || mate.state === "focus") {
    const bounds = mateWindow.getBounds();
    const limits = boundsForCurrentDisplay(bounds);
    mateWindow.setBounds({ ...bounds, y: limits.floorY });
  }
});

ipcMain.on("mate:set-focus", (_event, enabled) => {
  mate.focusMode = enabled;
  if (enabled) enterState("focus", 60 * 60 * 1000);
  else enterState("walk", randomBetween(5000, 11000));
});

ipcMain.on("mate:set-interaction", (event, payload) => {
  if (!mateWindow || event.sender !== mateWindow.webContents || mate.focusMode) return;
  if (payload.state !== "talk") return;
  if (interactionTimer) clearTimeout(interactionTimer);
  enterState("talk", payload.durationMs ?? 1600);
  interactionTimer = setTimeout(() => {
    if (!mate.focusMode && mate.state === "talk") enterState(mate.previousState || "walk", randomBetween(2400, 7000));
  }, payload.durationMs ?? 1600);
});

ipcMain.on("settings:open", () => createSettingsWindow());

app.whenReady().then(() => {
  createMateWindow();
  createSettingsWindow();
  startFileEventAdapter();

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
  if (fileEventAdapter) fileEventAdapter.stop();
  if (process.platform !== "darwin") app.quit();
});
