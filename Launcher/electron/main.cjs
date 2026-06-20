const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

let mainWindow;

function rendererUrl() {
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) return devServerUrl;

  const indexPath = path.join(app.getAppPath(), "dist", "index.html");
  return pathToFileURL(indexPath).toString();
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 980,
    height: 640,
    minWidth: 820,
    minHeight: 540,
    title: "GigaChad Within Launcher",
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

ipcMain.handle("launcher:quit", () => {
  app.quit();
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
