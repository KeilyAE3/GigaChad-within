const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("launcher", {
  quit: () => ipcRenderer.invoke("launcher:quit"),
});
