const { spawn } = require("node:child_process");

const vite = spawn("npm", ["run", "dev:web", "--", "--host", "127.0.0.1"], {
  shell: true,
  stdio: "inherit",
});

let electron;
const launchTimer = setTimeout(() => {
  electron = spawn("npm", ["run", "start"], {
    shell: true,
    stdio: "inherit",
    env: {
      ...process.env,
      VITE_DEV_SERVER_URL: "http://127.0.0.1:5173",
    },
  });

  electron.on("exit", (code) => {
    vite.kill();
    process.exit(code ?? 0);
  });
}, 1400);

process.on("SIGINT", () => {
  clearTimeout(launchTimer);
  electron?.kill();
  vite.kill();
  process.exit(0);
});
