const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("launcher", {
  getStatus: () => ipcRenderer.invoke("launcher:get-status"),
  installSelf: (options) => ipcRenderer.invoke("launcher:install-self", options),
  installAppPackage: () => ipcRenderer.invoke("launcher:install-app-package"),
  installAppPackageFiles: () => ipcRenderer.invoke("launcher:install-app-package-files"),
  installAppDependencies: () => ipcRenderer.invoke("launcher:install-app-dependencies"),
  launchInstalledApp: () => ipcRenderer.invoke("launcher:launch-installed-app"),
  runDevelopmentApp: () => ipcRenderer.invoke("launcher:run-development-app"),
  checkPython: () => ipcRenderer.invoke("launcher:check-python"),
  startPythonInstaller: () => ipcRenderer.invoke("launcher:start-python-installer"),
  listCharacters: () => ipcRenderer.invoke("launcher:list-characters"),
  installCharacter: (characterCode) => ipcRenderer.invoke("launcher:install-character", characterCode),
  testServer: () => ipcRenderer.invoke("launcher:test-server"),
  downloadTestFile: (targetKey) => ipcRenderer.invoke("launcher:download-test-file", targetKey),
  quit: () => ipcRenderer.invoke("launcher:quit"),
});
