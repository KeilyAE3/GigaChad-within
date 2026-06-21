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
const repoRoot = path.resolve(__dirname, "..", "..");
const characterProfilePath = path.resolve(repoRoot, "database_by_json", "character_profile", "character_profile.json");
const supportedAiCharacterCodes = new Set(["bocchi_gotoh", "blooky", "zundamon"]);
const defaultAiCharacterCode = "bocchi_gotoh";
const aiMaxBodyBytes = 16 * 1024;
const aiMaxMessageChars = 2000;
const geminiModel = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const geminiTimeoutMs = 25_000;
let characterProfilesCache = null;

function sendText(response, statusCode, message) {
  response.writeHead(statusCode, {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(message);
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(JSON.stringify(payload));
}

function normalizeAiCharacterCode(characterCode) {
  return supportedAiCharacterCodes.has(characterCode) ? characterCode : defaultAiCharacterCode;
}

function loadCharacterProfiles() {
  if (characterProfilesCache) return characterProfilesCache;

  const profiles = new Map();
  try {
    const raw = fs.readFileSync(characterProfilePath, "utf8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (item && typeof item.character_code === "string") {
          profiles.set(item.character_code, item);
        }
      }
    }
  } catch (error) {
    console.warn(`[AI] Character profile unavailable. ${error.message}`);
  }

  characterProfilesCache = profiles;
  return characterProfilesCache;
}

function pushPromptLine(lines, label, value) {
  if (typeof value === "string" && value.trim()) {
    lines.push(`${label}:`);
    lines.push(value.trim());
    lines.push("");
  }
}

function pushPromptList(lines, label, values) {
  if (!Array.isArray(values)) return;
  const cleaned = values.filter((value) => typeof value === "string" && value.trim());
  if (!cleaned.length) return;

  lines.push(`${label}:`);
  for (const value of cleaned) {
    lines.push(`- ${value.trim()}`);
  }
  lines.push("");
}

function buildCharacterSystemPrompt(characterCode) {
  const profile = loadCharacterProfiles().get(characterCode);
  if (!profile) {
    return [
      "당신은 DesktopMate의 캐릭터입니다.",
      "한국어로 1~2문장만 짧게 답합니다.",
      "말풍선에 바로 표시할 답변만 출력하고 설명문이나 메타 발언은 출력하지 않습니다.",
      "사용자를 심하게 비난하거나 공격하지 않습니다.",
    ].join("\n");
  }

  const profileJson = profile.profile_json || {};
  const speechStyle = profileJson.speech_style || {};
  const dialoguePolicy = profileJson.dialogue_policy || {};
  const lines = [`당신은 DesktopMate의 "${profile.character_name || characterCode}" 캐릭터입니다.`, ""];

  pushPromptLine(lines, "역할", profile.role);
  pushPromptLine(lines, "캐릭터 콘셉트", profile.concept);
  pushPromptList(lines, "성격", profileJson.personality);

  const speechLines = [];
  for (const key of ["style_summary", "sentence_length", "politeness"]) {
    if (typeof speechStyle[key] === "string" && speechStyle[key].trim()) {
      speechLines.push(speechStyle[key].trim());
    }
  }
  if (Array.isArray(speechStyle.catchphrases) && speechStyle.catchphrases.length) {
    speechLines.push(`대표 표현: ${speechStyle.catchphrases.join(", ")}`);
  }
  pushPromptList(lines, "말투", speechLines);
  pushPromptList(lines, "반드시 지킬 표현 정책", dialoguePolicy.do);
  pushPromptList(lines, "피해야 할 표현", dialoguePolicy.avoid);
  pushPromptList(lines, "응답 규칙", [
    "한국어로 답한다.",
    "1~2문장만 작성한다.",
    "말풍선에 바로 표시할 답변만 출력한다.",
    "설명문, 메타 발언, 캐릭터 설정 해설을 출력하지 않는다.",
    "사용자를 심하게 비난하거나 공격하지 않는다.",
  ]);

  return lines.join("\n").trim();
}

function readJsonBody(request, maxBytes) {
  return new Promise((resolve, reject) => {
    let body = "";
    let size = 0;

    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      size += Buffer.byteLength(chunk, "utf8");
      if (size > maxBytes) {
        reject(Object.assign(new Error("Request body too large."), { statusCode: 413 }));
        request.destroy();
        return;
      }
      body += chunk;
    });
    request.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(Object.assign(error, { statusCode: 400 }));
      }
    });
    request.on("error", reject);
  });
}

async function requestGeminiReply({ requestId, characterCode, message }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const error = new Error("GEMINI_API_KEY is not configured.");
    error.statusCode = 500;
    error.errorCode = "missing_api_key";
    throw error;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), geminiTimeoutMs);
  const startedAt = Date.now();

  try {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: geminiModel,
        messages: [
          { role: "system", content: buildCharacterSystemPrompt(characterCode) },
          { role: "user", content: message },
        ],
      }),
    });

    const elapsedMs = Date.now() - startedAt;
    if (!response.ok) {
      console.warn(`[AI] Gemini request failed requestId=${requestId} characterCode=${characterCode} status=${response.status} elapsedMs=${elapsedMs}`);
      const error = new Error("Gemini request failed.");
      error.statusCode = 502;
      error.errorCode = "gemini_request_failed";
      throw error;
    }

    const payload = await response.json();
    const reply = payload?.choices?.[0]?.message?.content;
    if (typeof reply !== "string" || !reply.trim()) {
      const error = new Error("Gemini returned an empty response.");
      error.statusCode = 502;
      error.errorCode = "empty_response";
      throw error;
    }

    console.log(`[AI] Gemini response ok requestId=${requestId} characterCode=${characterCode} elapsedMs=${elapsedMs}`);
    return reply.trim();
  } catch (error) {
    if (error.name === "AbortError") {
      const timeoutError = new Error("Gemini request timed out.");
      timeoutError.statusCode = 504;
      timeoutError.errorCode = "gemini_timeout";
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function serveAiChat(request, response) {
  let body;
  try {
    body = await readJsonBody(request, aiMaxBodyBytes);
  } catch (error) {
    const statusCode = error.statusCode || 400;
    sendJson(response, statusCode, {
      ok: false,
      requestId: "",
      error: statusCode === 413 ? "request_body_too_large" : "invalid_json",
      message: statusCode === 413 ? "요청 본문이 너무 큽니다." : "요청 JSON을 확인해 주세요.",
    });
    return;
  }

  const requestId = typeof body.requestId === "string" ? body.requestId.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const characterCode = normalizeAiCharacterCode(body.characterCode);

  if (!requestId || !message) {
    sendJson(response, 400, {
      ok: false,
      requestId,
      error: "invalid_request",
      message: "requestId와 message가 필요합니다.",
    });
    return;
  }

  if (message.length > aiMaxMessageChars) {
    sendJson(response, 400, {
      ok: false,
      requestId,
      error: "message_too_long",
      message: "메시지가 너무 깁니다.",
    });
    return;
  }

  try {
    const reply = await requestGeminiReply({ requestId, characterCode, message });
    sendJson(response, 200, {
      ok: true,
      requestId,
      message: reply,
      provider: "gemini",
      characterCode,
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    const errorCode = error.errorCode || "gemini_request_failed";
    console.warn(`[AI] Request failed requestId=${requestId} characterCode=${characterCode} error=${errorCode}`);
    sendJson(response, statusCode, {
      ok: false,
      requestId,
      error: errorCode,
      message: statusCode === 504 ? "AI 응답 시간이 초과되었습니다." : "AI 응답을 생성하지 못했습니다.",
    });
  }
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

  if (request.method === "POST" && url.pathname === "/api/ai-chat") {
    void serveAiChat(request, response);
    return;
  }

  sendText(response, 404, "Not found.");
});

server.listen(port, host, () => {
  console.log(`File service listening at http://${host}:${port}`);
  console.log(`Package directory: ${packageDir}`);
  console.log(`AI provider=gemini model=${geminiModel} hasApiKey=${Boolean(process.env.GEMINI_API_KEY)}`);
});
