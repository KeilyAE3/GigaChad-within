const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktopMate", {
  startDrag(point) {
    ipcRenderer.send("mate:start-drag", point);
  },
  dragTo(point) {
    ipcRenderer.send("mate:drag-to", point);
  },
  endDrag() {
    ipcRenderer.send("mate:end-drag");
  },
  cancelDrag() {
    ipcRenderer.send("mate:cancel-drag");
  },
  openSettings() {
    ipcRenderer.send("settings:open");
  },
  updateLayout(rect) {
    ipcRenderer.send("mate:update-layout", rect);
  },
  setFocusMode(enabled) {
    ipcRenderer.send("mate:set-focus", enabled);
  },
  setInteraction(payload) {
    ipcRenderer.send("mate:set-interaction", payload);
  },
  holdReaction(payload) {
    ipcRenderer.send("mate:hold-reaction", payload);
  },
  setPresenceMode(payload) {
    ipcRenderer.send("mate:set-presence", payload);
  },
  launchWebcamModule() {
    return ipcRenderer.invoke("webcam:launch");
  },
  stopWebcamModule() {
    return ipcRenderer.invoke("webcam:stop");
  },
  showWebcamPreview() {
    return ipcRenderer.invoke("webcam:preview-show");
  },
  hideWebcamPreview() {
    return ipcRenderer.invoke("webcam:preview-hide");
  },
  loadDialogueDatabase(options) {
    return ipcRenderer.invoke("dialogue-db:load", options);
  },
  sendAiChatRequest(payload) {
    return ipcRenderer.invoke("ai-chat:send-request", payload);
  },
  onWebcamStatus(callback) {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("webcam:status", listener);
    return () => ipcRenderer.removeListener("webcam:status", listener);
  },
  onSnapshot(callback) {
    const listener = (_event, snapshot) => callback(snapshot);
    ipcRenderer.on("mate:snapshot", listener);
    return () => ipcRenderer.removeListener("mate:snapshot", listener);
  },
  onMateEvent(callback) {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("mate:event", listener);
    return () => ipcRenderer.removeListener("mate:event", listener);
  },
});

contextBridge.exposeInMainWorld("desktopMateConfig", {
  getConfig() {
    return ipcRenderer.invoke("desktopmate:get-config");
  },
  listCharacters() {
    return ipcRenderer.invoke("desktopmate:list-characters");
  },
  selectCharacter(characterCode) {
    return ipcRenderer.invoke("desktopmate:set-selected-character", characterCode);
  },
  restartApp() {
    return ipcRenderer.invoke("desktopmate:restart-app");
  },
});
