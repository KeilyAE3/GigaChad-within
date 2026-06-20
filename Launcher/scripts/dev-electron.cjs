const { spawn } = require("node:child_process");
const net = require("node:net");

const port = 5174;
const host = "127.0.0.1";
const devServerUrl = `http://${host}:${port}`;

function waitForPort() {
  return new Promise((resolve) => {
    const tryConnect = () => {
      const socket = net.createConnection(port, host);
      socket.once("connect", () => {
        socket.end();
        resolve();
      });
      socket.once("error", () => {
        setTimeout(tryConnect, 120);
      });
    };

    tryConnect();
  });
}

const vite = spawn("npm", ["run", "dev:web", "--", "--host", host, "--port", String(port)], {
  shell: true,
  stdio: "inherit",
});

waitForPort().then(() => {
  const electron = spawn("npx", ["electron", "."], {
    shell: true,
    stdio: "inherit",
    env: {
      ...process.env,
      VITE_DEV_SERVER_URL: devServerUrl,
    },
  });

  electron.on("exit", (code) => {
    vite.kill();
    process.exit(code ?? 0);
  });
});

process.on("SIGINT", () => {
  vite.kill();
  process.exit(0);
});
