const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const host = process.env.HOST || "0.0.0.0";
const port = Number(process.env.PORT || 8080);
const packageDir = path.resolve(__dirname, "package");
const siteDirCandidates = [
  process.env.SITE_DIR,
  path.resolve(__dirname, "site"),
  path.resolve(__dirname, "..", "..", "site"),
].filter(Boolean);
const siteDir = siteDirCandidates.find((candidate) => fs.existsSync(candidate)) || siteDirCandidates[0];
const indexPath = path.resolve(siteDir, "index.html");
const downloadErrorPath = path.resolve(siteDir, "download-error.html");

function sendText(response, statusCode, message) {
  response.writeHead(statusCode, {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(message);
}

function safePackagePath(filename) {
  if (!filename || filename !== path.basename(filename) || /["\r\n]/.test(filename)) {
    return null;
  }

  const filePath = path.resolve(packageDir, filename);
  if (!filePath.startsWith(packageDir + path.sep)) {
    return null;
  }

  return {
    filePath,
    downloadName: filename,
  };
}

function safePackageRelativePath(relativePath) {
  if (!relativePath || /["\r\n]/.test(relativePath)) {
    return null;
  }

  const normalized = path.normalize(relativePath).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.resolve(packageDir, normalized);
  if (!filePath.startsWith(packageDir + path.sep)) {
    return null;
  }

  return filePath;
}

function safeCharacterCode(characterCode) {
  if (!characterCode || !/^[a-zA-Z0-9_-]+$/.test(characterCode)) {
    return null;
  }

  return characterCode;
}

function contentTypeFor(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".zip") return "application/zip";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".js") return "text/javascript; charset=utf-8";
  return "application/octet-stream";
}

function sendFile(response, filePath, options = {}) {
  fs.stat(filePath, (statError, stat) => {
    if (statError || !stat.isFile()) {
      sendText(response, options.missingStatusCode || 404, options.missingMessage || "File not found.");
      return;
    }

    const headers = {
      "content-type": options.contentType || contentTypeFor(filePath),
      "content-length": stat.size,
      "cache-control": "no-store",
    };

    if (options.downloadName) {
      headers["content-disposition"] = `attachment; filename="${options.downloadName}"`;
    }

    response.writeHead(options.statusCode || 200, headers);

    const stream = fs.createReadStream(filePath);
    stream.on("error", () => {
      if (!response.headersSent) {
        sendText(response, 500, options.readErrorMessage || "Failed to read file.");
      } else {
        response.destroy();
      }
    });
    stream.pipe(response);
  });
}

function serveDownloadError(response) {
  sendFile(response, downloadErrorPath, {
    statusCode: 404,
    contentType: "text/html; charset=utf-8",
    missingStatusCode: 404,
    missingMessage: "Download file not found.",
    readErrorMessage: "Failed to read download-error.html.",
  });
}

function redirectToDownloadError(response) {
  response.writeHead(302, {
    location: "/download-error.html",
    "cache-control": "no-store",
  });
  response.end();
}

function serveDownload(request, response, url) {
  const filename = url.searchParams.get("filename");
  const packageFile = safePackagePath(filename);

  if (!packageFile) {
    redirectToDownloadError(response);
    return;
  }

  fs.stat(packageFile.filePath, (statError, stat) => {
    if (statError || !stat.isFile()) {
      redirectToDownloadError(response);
      return;
    }

    sendFile(response, packageFile.filePath, {
      downloadName: packageFile.downloadName,
      readErrorMessage: "Failed to read package file.",
    });
  });
}

function serveCharacterDownload(request, response, url) {
  const characterCode = safeCharacterCode(url.searchParams.get("character_code"));
  if (!characterCode) {
    redirectToDownloadError(response);
    return;
  }

  const candidates = [
    path.resolve(packageDir, "characters", `${characterCode}.zip`),
    path.resolve(packageDir, "character", `${characterCode}.zip`),
  ];
  const packageFilePath = candidates.find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile());

  if (!packageFilePath) {
    redirectToDownloadError(response);
    return;
  }

  sendFile(response, packageFilePath, {
    downloadName: `${characterCode}.zip`,
    readErrorMessage: "Failed to read character package file.",
  });
}

function servePackageStatic(response, url) {
  const relativePath = decodeURIComponent(url.pathname.replace(/^\/package\//, ""));
  const filePath = safePackageRelativePath(relativePath);

  if (!filePath) {
    sendText(response, 404, "File not found.");
    return;
  }

  sendFile(response, filePath, {
    missingMessage: "File not found.",
    readErrorMessage: "Failed to read package file.",
  });
}

function serveIndex(response) {
  sendFile(response, indexPath, {
    contentType: "text/html; charset=utf-8",
    missingMessage: "index.html not found.",
    readErrorMessage: "Failed to read index.html.",
  });
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);

  if (request.method === "GET" && url.pathname === "/") {
    serveIndex(response);
    return;
  }

  if (request.method === "GET" && url.pathname === "/tester/download") {
    serveDownload(request, response, url);
    return;
  }

  if (request.method === "GET" && url.pathname === "/tester/download-character") {
    serveCharacterDownload(request, response, url);
    return;
  }

  if (request.method === "GET" && url.pathname.startsWith("/package/")) {
    servePackageStatic(response, url);
    return;
  }

  if (request.method === "GET" && url.pathname === "/download-error.html") {
    serveDownloadError(response);
    return;
  }

  sendText(response, 404, "Not found.");
});

server.listen(port, host, () => {
  console.log(`File service listening at http://${host}:${port}`);
  console.log(`Package directory: ${packageDir}`);
});
