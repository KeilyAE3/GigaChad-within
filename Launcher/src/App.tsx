import { useEffect, useMemo, useState } from "react";

type TabId = "setup" | "home" | "apps" | "extension" | "server" | "settings";

type DownloadState = Record<DownloadTargetKey, DownloadTestResult | null>;
type LoadingState = {
  setup: boolean;
  appInstall: boolean;
  appDependencies: boolean;
  aiBridgeRestart: boolean;
  launchApp: boolean;
  devRun: boolean;
  pythonCheck: boolean;
  pythonInstall: boolean;
  characterList: boolean;
  characterInstall: boolean;
  html: boolean;
  sampleImage: boolean;
  simpleZip: boolean;
  apiZip: boolean;
};

const tabs: Array<{ id: TabId; label: string; title: string; body: string }> = [
  {
    id: "setup",
    label: "런처 최초 설정",
    title: "런처 최초 설정",
    body: "서버의 런처 ZIP을 Program Files에 설치하고 시작 메뉴에서 실행할 수 있게 준비합니다.",
  },
  {
    id: "home",
    label: "Home",
    title: "런처 홈",
    body: "설치된 본 앱 상태를 확인하고 실행합니다.",
  },
  {
    id: "apps",
    label: "Apps",
    title: "앱 설치 및 업데이트",
    body: "서버에서 본 앱 패키지를 내려받아 현재 Windows 계정의 AppData에 설치합니다.",
  },
  {
    id: "extension",
    label: "Extension",
    title: "캐릭터 확장",
    body: "서버에 올라간 캐릭터 리소스를 내려받아 앱의 database_by_json과 DesktopMate assets에 추가합니다.",
  },
  {
    id: "server",
    label: "서버 연결 테스트",
    title: "서버 연결 테스트",
    body: "HTML 응답, 단순 파일 다운로드, 서버 API 다운로드 요청을 확인합니다.",
  },
  {
    id: "settings",
    label: "Settings",
    title: "설정",
    body: "설치 경로와 실행 환경을 확인합니다.",
  },
];

const initialDownloadState: DownloadState = {
  sampleImage: null,
  simpleZip: null,
  apiZip: null,
};

const initialLoadingState: LoadingState = {
  setup: false,
  appInstall: false,
  appDependencies: false,
  aiBridgeRestart: false,
  launchApp: false,
  devRun: false,
  pythonCheck: false,
  pythonInstall: false,
  characterList: false,
  characterInstall: false,
  html: false,
  sampleImage: false,
  simpleZip: false,
  apiZip: false,
};

function formatBytes(bytes?: number) {
  if (typeof bytes !== "number") return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function stringValue(value: unknown) {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function ResultNotice({ result }: { result: ActionResult | CharacterInstallResult | null }) {
  if (!result) return null;

  return (
    <div className={result.ok ? "success-box" : "error-box"} role={result.ok ? "status" : "alert"}>
      <strong>{result.ok ? "완료" : "문제가 생겼습니다"}</strong>
      <p>{result.message ?? (result.ok ? "작업이 완료되었습니다." : "작업을 완료하지 못했습니다.")}</p>
      {result.detail && <code>{result.detail}</code>}
    </div>
  );
}

function DownloadResultView({ result }: { result: DownloadTestResult | null }) {
  if (!result) return null;

  if (!result.ok) {
    return (
      <div className="error-box" role="alert">
        <strong>다운로드 실패</strong>
        <p>{result.error ?? "파일을 받을 수 없습니다."}</p>
      </div>
    );
  }

  return (
    <div className="download-result">
      <strong>{result.filename} 저장 완료</strong>
      <span>{formatBytes(result.bytes)}</span>
      {result.savedPath && <code>{result.savedPath}</code>}
      {result.previewDataUrl && <img src={result.previewDataUrl} alt="sample preview" />}
    </div>
  );
}

function StatusRow({ label, value }: { label: string; value?: string | boolean | null }) {
  return (
    <div className="status-row">
      <span>{label}</span>
      <strong>{typeof value === "boolean" ? (value ? "확인됨" : "없음") : value || "-"}</strong>
    </div>
  );
}

function ProfileField({ label, value }: { label: string; value: unknown }) {
  const text = stringValue(value);
  if (!text) return null;

  return (
    <div className="profile-field">
      <span>{label}</span>
      <p>{text}</p>
    </div>
  );
}

function App() {
  const [activeTab, setActiveTab] = useState<TabId>("home");
  const [createDesktopShortcut, setCreateDesktopShortcut] = useState(true);
  const [status, setStatus] = useState<LauncherStatus | null>(null);
  const [pythonStatus, setPythonStatus] = useState<PythonStatus | null>(null);
  const [setupResult, setSetupResult] = useState<ActionResult | null>(null);
  const [appInstallResult, setAppInstallResult] = useState<ActionResult | null>(null);
  const [appDependencyResult, setAppDependencyResult] = useState<ActionResult | null>(null);
  const [launchResult, setLaunchResult] = useState<ActionResult | null>(null);
  const [aiBridgeResult, setAiBridgeResult] = useState<ActionResult | null>(null);
  const [devRunResult, setDevRunResult] = useState<ActionResult | null>(null);
  const [pythonInstallResult, setPythonInstallResult] = useState<ActionResult | null>(null);
  const [characterListResult, setCharacterListResult] = useState<CharacterListResult | null>(null);
  const [characterInstallResult, setCharacterInstallResult] = useState<CharacterInstallResult | null>(null);
  const [launcherConfig, setLauncherConfig] = useState<LauncherConfig | null>(null);
  const [launcherConfigResult, setLauncherConfigResult] = useState<ActionResult | null>(null);
  const [selectedCharacterCode, setSelectedCharacterCode] = useState<string>("");
  const [htmlResult, setHtmlResult] = useState<HtmlTestResult | null>(null);
  const [downloadResults, setDownloadResults] = useState<DownloadState>(initialDownloadState);
  const [loading, setLoading] = useState<LoadingState>(initialLoadingState);

  const currentTab = useMemo(() => tabs.find((tab) => tab.id === activeTab) ?? tabs[0], [activeTab]);
  const characters = characterListResult?.profiles ?? [];
  const selectedCharacter = useMemo(
    () => characters.find((character) => character.character_code === selectedCharacterCode) ?? characters[0],
    [characters, selectedCharacterCode],
  );

  const withLoading = async <T extends keyof LoadingState>(key: T, task: () => Promise<void>) => {
    setLoading((current) => ({ ...current, [key]: true }));
    try {
      await task();
    } finally {
      setLoading((current) => ({ ...current, [key]: false }));
    }
  };

  const refreshStatus = async () => {
    const nextStatus = await window.launcher?.getStatus();
    if (nextStatus) {
      setStatus(nextStatus);
      if (nextStatus.launcher.installed && activeTab === "setup") {
        setActiveTab("home");
      }
    }
  };

  const refreshAiBridgeStatus = async () => {
    const aiBridge = await window.launcher?.getAiBridgeStatus();
    if (aiBridge) {
      setStatus((current) => (current ? { ...current, aiBridge } : current));
    }
  };

  const refreshLauncherConfig = async () => {
    const config = await window.launcher?.getLauncherConfig();
    if (config) {
      setLauncherConfig(config);
      setSelectedCharacterCode(config.characterCode);
    }
  };

  async function handlePythonCheck() {
    await withLoading("pythonCheck", async () => {
      const result = await window.launcher?.checkPython();
      if (result) setPythonStatus(result);
    });
  }

  async function handleCharacterListClick() {
    await withLoading("characterList", async () => {
      const result = await window.launcher?.listCharacters();
      if (result) {
        setCharacterListResult(result);
        if (!selectedCharacterCode && result.profiles[0]) {
          setSelectedCharacterCode(result.profiles[0].character_code);
        }
      }
    });
  }

  useEffect(() => {
    refreshStatus();
    void refreshLauncherConfig();
    void handlePythonCheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (activeTab === "extension" && !characterListResult && !loading.characterList) {
      void handleCharacterListClick();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const handleSetupClick = async () => {
    await withLoading("setup", async () => {
      setSetupResult(null);
      const result = await window.launcher?.installSelf({ createDesktopShortcut });
      setSetupResult(result ?? { ok: false, message: "런처 연결 객체를 찾지 못했습니다." });
      await refreshStatus();
    });
  };

  const handleAppInstallClick = async () => {
    await withLoading("appInstall", async () => {
      setAppInstallResult(null);
      const result = await window.launcher?.installAppPackageFiles();
      setAppInstallResult(result ?? { ok: false, message: "런처 연결 객체를 찾지 못했습니다." });
      await refreshStatus();
    });
  };

  const handleAppDependencyInstallClick = async () => {
    await withLoading("appDependencies", async () => {
      setAppDependencyResult(null);
      const result = await window.launcher?.installAppDependencies();
      setAppDependencyResult(result ?? { ok: false, message: "Launcher bridge was not found." });
      await refreshStatus();
    });
  };

  const handleLaunchClick = async () => {
    await withLoading("launchApp", async () => {
      setLaunchResult(null);
      const result = await window.launcher?.launchInstalledApp();
      setLaunchResult(result ?? { ok: false, message: "런처 연결 객체를 찾지 못했습니다." });
      await refreshStatus();
    });
  };

  const handleAiBridgeRestartClick = async () => {
    await withLoading("aiBridgeRestart", async () => {
      setAiBridgeResult(null);
      const result = await window.launcher?.restartAiBridge();
      setAiBridgeResult(result ?? { ok: false, message: "Launcher bridge was not found." });
      await refreshAiBridgeStatus();
      await refreshStatus();
    });
  };

  const handleLauncherCharacterSelect = async (characterCode: string) => {
    setSelectedCharacterCode(characterCode);
    const result = await window.launcher?.setLauncherCharacter(characterCode);
    if (result?.config) {
      setLauncherConfig(result.config);
      setSelectedCharacterCode(result.config.characterCode);
    }
    setLauncherConfigResult(result ?? { ok: false, message: "Launcher bridge was not found." });
  };

  const handleDevRunClick = async () => {
    await withLoading("devRun", async () => {
      setDevRunResult(null);
      const result = await window.launcher?.runDevelopmentApp();
      setDevRunResult(result ?? { ok: false, message: "런처 연결 객체를 찾지 못했습니다." });
    });
  };

  const handlePythonInstallClick = async () => {
    await withLoading("pythonInstall", async () => {
      setPythonInstallResult(null);
      const result = await window.launcher?.startPythonInstaller();
      setPythonInstallResult(result ?? { ok: false, message: "런처 연결 객체를 찾지 못했습니다." });
    });
  };

  const handleCharacterInstallClick = async () => {
    if (!selectedCharacter) return;

    await withLoading("characterInstall", async () => {
      setCharacterInstallResult(null);
      const result = await window.launcher?.installCharacter(selectedCharacter.character_code);
      setCharacterInstallResult(result ?? { ok: false, message: "런처 연결 객체를 찾지 못했습니다." });
      await handleCharacterListClick();
    });
  };

  const handleHtmlTestClick = async () => {
    await withLoading("html", async () => {
      setHtmlResult(null);
      const result = await window.launcher?.testServer();
      setHtmlResult(
        result ?? {
          ok: false,
          url: "http://2243104.dauswc.org/",
          error: "런처 연결 객체를 찾을 수 없습니다.",
        },
      );
    });
  };

  const handleDownloadClick = async (targetKey: DownloadTargetKey) => {
    await withLoading(targetKey, async () => {
      setDownloadResults((current) => ({ ...current, [targetKey]: null }));
      const result = await window.launcher?.downloadTestFile(targetKey);
      setDownloadResults((current) => ({
        ...current,
        [targetKey]: result ?? {
          ok: false,
          error: "런처 연결 객체를 찾을 수 없습니다.",
        },
      }));
    });
  };

  const handleQuitClick = () => {
    window.launcher?.quit();
  };

  const handleThumbError = (event: React.SyntheticEvent<HTMLImageElement>, fallbackUrl?: string) => {
    const image = event.currentTarget;
    if (fallbackUrl && image.src !== fallbackUrl) {
      image.src = fallbackUrl;
      return;
    }
    image.style.visibility = "hidden";
  };

  const appMissing = status ? !status.app.installed : true;
  const appLaunchUnavailable = status ? !status.app.canLaunch : true;

  return (
    <main className="launcher-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">G</span>
          <div>
            <strong>GigaChad Within</strong>
            <span>Launcher</span>
          </div>
        </div>

        <nav className="tabs" aria-label="Launcher sections">
          {tabs.map((tab) => (
            <button
              className={tab.id === activeTab ? "tab active" : "tab"}
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </aside>

      <section className="content">
        <header className="topbar">
          <div>
            <p className="eyebrow">Installer</p>
            <h1>{currentTab.title}</h1>
            <p>{currentTab.body}</p>
          </div>
          <button className="secondary-button" type="button" onClick={handleQuitClick}>
            종료
          </button>
        </header>

        {activeTab === "setup" && (
          <section className="server-stack">
            {!status?.launcher.installed && (
              <article className="welcome-card">
                <p className="eyebrow">Welcome</p>
                <h2>환영합니다!</h2>
                <p>서버의 런처 ZIP을 Program Files에 설치하고 시작 메뉴에서 실행할 수 있게 설정합니다.</p>
              </article>
            )}

            <article className="test-card">
              <div>
                <p className="panel-label">런처 설치 위치</p>
                <h2>Program Files 등록</h2>
                <p>서버에서 GigaChad_Launcher.zip을 내려받아 설치합니다. 관리자 권한 승인이 필요합니다.</p>
              </div>

              <div className="status-grid">
                <StatusRow label="설치 상태" value={status?.launcher.installed ?? false} />
                <StatusRow label="설치 대상" value={status?.launcher.installDir} />
              </div>

              <label className="check-row">
                <input
                  type="checkbox"
                  checked={createDesktopShortcut}
                  onChange={(event) => setCreateDesktopShortcut(event.target.checked)}
                />
                바탕 화면 바로가기 만들기
              </label>

              <div className="action-row">
                <button className="primary-button" type="button" onClick={handleSetupClick} disabled={loading.setup}>
                  {loading.setup ? "설정 중..." : "런처 최초 설정 실행"}
                </button>
                <button className="secondary-button" type="button" onClick={refreshStatus}>
                  상태 새로고침
                </button>
              </div>

              <ResultNotice result={setupResult} />
            </article>
          </section>
        )}

        {activeTab === "home" && (
          <section className="server-stack">
            <article className="test-card">
              <div>
                <p className="panel-label">본 앱 상태</p>
                <h2>{appMissing ? "아직 앱을 다운받은 상태가 아닙니다." : "설치된 앱이 감지되었습니다."}</h2>
                <p>
                  설치 위치는 현재 Windows 계정의 Roaming AppData입니다. 배포용 실행 파일이 있으면 앱 실행 버튼이
                  활성화됩니다.
                </p>
              </div>

              <div className="status-grid">
                <StatusRow label="앱 폴더" value={status?.app.appDir} />
                <StatusRow label="앱 폴더 존재" value={status?.app.installed ?? false} />
                <StatusRow label="실행 파일" value={status?.app.exe || "실행에 문제가 생겼습니다. 재설치 해주십시오."} />
                <StatusRow label="AI Bridge" value={status?.aiBridge?.status ?? "stopped"} />
                <StatusRow label="AI Bridge mode" value={status?.aiBridge?.mode} />
                <StatusRow label="AI Bridge PID" value={status?.aiBridge?.pid ? String(status.aiBridge.pid) : "-"} />
                <StatusRow label="AI Bridge log" value={status?.aiBridge?.logPath} />
              </div>

              {appMissing && (
                <div className="warning-box">
                  <strong>미설치</strong>
                  <p>Apps 탭에서 GigaChadWithin 패키지를 먼저 설치해 주세요.</p>
                </div>
              )}

              <div className="button-grid">
                <button
                  className="primary-button"
                  type="button"
                  onClick={handleLaunchClick}
                  disabled={loading.launchApp || loading.aiBridgeRestart || appLaunchUnavailable}
                >
                  {loading.launchApp ? "실행 중..." : "앱 실행"}
                </button>
                <button className="secondary-button" type="button" onClick={handleDevRunClick} disabled={loading.devRun}>
                  {loading.devRun ? "테스트용 실행 중..." : "테스트용 실행"}
                </button>
                <button className="secondary-button" type="button" onClick={refreshStatus}>
                  상태 새로고침
                </button>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={handleAiBridgeRestartClick}
                  disabled={loading.aiBridgeRestart || loading.launchApp}
                >
                  {loading.aiBridgeRestart ? "AI Bridge starting..." : "AI Bridge restart"}
                </button>
              </div>

              <ResultNotice result={launchResult} />
              <ResultNotice result={aiBridgeResult} />
              <ResultNotice result={devRunResult} />
            </article>
          </section>
        )}

        {activeTab === "apps" && (
          <section className="server-stack">
            <article className="test-card">
              <div>
                <p className="panel-label">Python 권장 환경</p>
                <h2>Python 3.11 설치 권장</h2>
                <p>음성, 자세 인식, 개발 실행에는 Python 3.11 및 가상환경 구성이 필요합니다.</p>
              </div>

              <div className="status-grid">
                <StatusRow label="Python 확인" value={pythonStatus?.ok ?? false} />
                <StatusRow label="권장 버전" value={pythonStatus?.recommended ?? false} />
                <StatusRow label="감지 결과" value={pythonStatus?.version || pythonStatus?.message} />
              </div>

              <div className="button-grid">
                <button className="secondary-button" type="button" onClick={handlePythonCheck} disabled={loading.pythonCheck}>
                  {loading.pythonCheck ? "확인 중..." : "Python 상태 확인"}
                </button>
                <button
                  className="primary-button"
                  type="button"
                  onClick={handlePythonInstallClick}
                  disabled={loading.pythonInstall}
                >
                  {loading.pythonInstall ? "설치 명령 실행 중..." : "Python 3.11 설치 명령 실행"}
                </button>
              </div>

              <ResultNotice result={pythonInstallResult} />
            </article>

            <article className="test-card">
              <div>
                <p className="panel-label">GigaChadWithin 패키지</p>
                <h2>버전 0.1 패키지 설치</h2>
                <p>서버에서 GigaChad-within.zip을 받아 압축을 풀고 현재 Windows 계정의 Roaming AppData에 설치합니다.</p>
              </div>

              <div className="status-grid">
                <StatusRow label="설치 폴더" value={status?.app.appDir} />
                <StatusRow label="설치 상태" value={status?.app.installed ?? false} />
                <StatusRow label="실행 가능" value={status?.app.canLaunch ?? false} />
              </div>

              <div className="action-row">
                <button
                  className="primary-button"
                  type="button"
                  onClick={handleAppInstallClick}
                  disabled={loading.appInstall}
                >
                  {loading.appInstall ? "패키지 복사 중..." : "1. 패키지 다운로드/압축 풀기"}
                </button>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={handleAppDependencyInstallClick}
                  disabled={loading.appDependencies}
                >
                  {loading.appDependencies ? "의존성 설치 중..." : "2. Python 의존성 설치"}
                </button>
              </div>

              <ResultNotice result={appInstallResult} />
              <ResultNotice result={appDependencyResult} />
            </article>
          </section>
        )}

        {activeTab === "extension" && (
          <section className="server-stack">
            <article className="test-card">
              <div>
                <p className="panel-label">Character Extension</p>
                <h2>다운로드 가능한 캐릭터</h2>
                <p>
                  서버의 package/characters/character_profile.json 목록을 기준으로 캐릭터를 표시합니다. 캐릭터 ZIP을
                  설치하면 database_by_json과 DesktopMate 캐릭터 assets 경로에 파일을 배치합니다.
                </p>
              </div>

              <div className="action-row">
                <button className="secondary-button" type="button" onClick={handleCharacterListClick} disabled={loading.characterList}>
                  {loading.characterList ? "목록 불러오는 중..." : "캐릭터 목록 새로고침"}
                </button>
                {characterListResult?.catalogUrl && <span>{characterListResult.catalogUrl}</span>}
              </div>

              {characterListResult && !characterListResult.ok && (
                <div className="error-box" role="alert">
                  <strong>캐릭터 목록 요청 실패</strong>
                  <p>{characterListResult.message}</p>
                </div>
              )}

              <div className="extension-layout">
                <div className="character-grid" aria-label="Character list">
                  {characters.length === 0 && (
                    <div className="empty-box">
                      <strong>목록 없음</strong>
                      <p>서버 캐릭터 목록을 아직 불러오지 않았습니다.</p>
                    </div>
                  )}

                  {characters.map((character) => (
                    <button
                      className={
                        character.character_code === selectedCharacter?.character_code
                          ? "character-card active"
                          : "character-card"
                      }
                      key={character.character_code}
                      type="button"
                      onClick={() => void handleLauncherCharacterSelect(character.character_code)}
                    >
                      <img
                        src={character.thumbnailUrl}
                        alt={`${character.character_name ?? character.character_code} thumbnail`}
                        onError={(event) => handleThumbError(event, character.thumbnailFallbackUrl)}
                      />
                      <strong>{character.character_name ?? character.character_code}</strong>
                      <span>{character.character_code}</span>
                      {character.installed && <em>설치됨</em>}
                    </button>
                  ))}
                </div>

                <aside className="character-detail">
                  {selectedCharacter ? (
                    <>
                      <div>
                        <p className="panel-label">Selected</p>
                        <h2>{selectedCharacter.character_name ?? selectedCharacter.character_code}</h2>
                      </div>

                      <div className="status-grid">
                        <StatusRow label="캐릭터 코드" value={selectedCharacter.character_code} />
                        <StatusRow label="설치 상태" value={selectedCharacter.installed ?? false} />
                        <StatusRow label="설치 루트" value={characterListResult?.installRoot ?? status?.app.appDir} />
                      </div>

                      <ProfileField label="원본 이름" value={selectedCharacter.original_name} />
                      <ProfileField label="역할" value={selectedCharacter.role} />
                      <ProfileField label="컨셉" value={selectedCharacter.concept} />

                      <button
                        className="primary-button"
                        type="button"
                        onClick={handleCharacterInstallClick}
                        disabled={loading.characterInstall}
                      >
                        {loading.characterInstall ? "다운로드 중..." : "선택한 캐릭터 다운로드"}
                      </button>

                      <ResultNotice result={characterInstallResult} />
                    </>
                  ) : (
                    <div className="empty-box">
                      <strong>캐릭터를 선택하세요</strong>
                      <p>왼쪽 목록의 썸네일을 누르면 캐릭터 정보가 표시됩니다.</p>
                    </div>
                  )}
                </aside>
              </div>
            </article>
          </section>
        )}

        {activeTab === "server" && (
          <section className="server-stack" aria-live="polite">
            <article className="test-card">
              <div>
                <p className="panel-label">HTML 응답 테스트</p>
                <h2>index.html 요청</h2>
                <p>http://2243104.dauswc.org/ 로 GET 요청을 보내고 HTML 응답 본문을 확인합니다.</p>
              </div>

              <div className="action-row">
                <button className="primary-button" type="button" onClick={handleHtmlTestClick} disabled={loading.html}>
                  {loading.html ? "요청 중..." : "HTML 응답 테스트"}
                </button>
              </div>

              {htmlResult?.ok && (
                <div className="response-box">
                  <div className="response-header">
                    <strong>index.html 응답 확인</strong>
                    <span>
                      HTTP {htmlResult.status} {htmlResult.statusText}
                    </span>
                  </div>
                  <textarea readOnly value={htmlResult.body ?? ""} />
                </div>
              )}

              {htmlResult && !htmlResult.ok && (
                <div className="error-box" role="alert">
                  <strong>서버 연결 실패</strong>
                  <p>{htmlResult.error ?? "응답을 받을 수 없습니다."}</p>
                </div>
              )}
            </article>

            <article className="test-card">
              <div>
                <p className="panel-label">파일 단순 요청 테스트</p>
                <h2>파이썬 기본 웹서버 파일 다운로드</h2>
                <p>100.109.235.82:8080 서버에서 이미지와 ZIP 파일을 직접 받아 저장합니다.</p>
              </div>

              <div className="button-grid">
                <button
                  className="primary-button"
                  type="button"
                  onClick={() => handleDownloadClick("sampleImage")}
                  disabled={loading.sampleImage}
                >
                  {loading.sampleImage ? "이미지 요청 중..." : "sample.png 받기"}
                </button>
                <button
                  className="primary-button"
                  type="button"
                  onClick={() => handleDownloadClick("simpleZip")}
                  disabled={loading.simpleZip}
                >
                  {loading.simpleZip ? "ZIP 요청 중..." : "GigaChad-within.zip 받기"}
                </button>
              </div>

              <DownloadResultView result={downloadResults.sampleImage} />
              <DownloadResultView result={downloadResults.simpleZip} />
            </article>

            <article className="test-card">
              <div>
                <p className="panel-label">실행된 서버에 직접 API 요청 테스트</p>
                <h2>도메인 매핑 다운로드 API</h2>
                <p>도메인에 매핑된 다운로드 API로 ZIP 파일을 받을 수 있는지 확인합니다.</p>
              </div>

              <div className="action-row">
                <button
                  className="primary-button"
                  type="button"
                  onClick={() => handleDownloadClick("apiZip")}
                  disabled={loading.apiZip}
                >
                  {loading.apiZip ? "API 요청 중..." : "API로 ZIP 받기"}
                </button>
              </div>

              <DownloadResultView result={downloadResults.apiZip} />
            </article>
          </section>
        )}

        {activeTab === "settings" && (
          <section className="panel">
            <div className="test-card">
              <div>
                <p className="panel-label">Launcher Config</p>
                <h2>캐릭터 설정</h2>
                <p>선택한 캐릭터를 launcher-config.json에 저장하고 DesktopMate 실행 시 전달합니다.</p>
              </div>

              <label className="form-row">
                <span>캐릭터</span>
                <select
                  value={selectedCharacterCode || launcherConfig?.characterCode || "bocchi_gotoh"}
                  onChange={(event) => void handleLauncherCharacterSelect(event.target.value)}
                >
                  <option value="bocchi_gotoh">고토 히토리</option>
                  <option value="blooky">블루키</option>
                  <option value="zundamon">즌다몬</option>
                </select>
              </label>

              <div className="status-grid">
                <StatusRow label="설정 파일" value={launcherConfig?.configPath} />
                <StatusRow label="저장된 캐릭터" value={launcherConfig?.characterCode} />
              </div>

              <ResultNotice result={launcherConfigResult} />
            </div>

            <div>
              <p className="panel-label">현재 경로</p>
              <h2>설치 및 실행 경로</h2>
              <p>런처와 본 앱이 바라보는 기본 경로입니다.</p>
            </div>

            <div className="status-grid">
              <StatusRow label="런처 설치 폴더" value={status?.launcher.installDir} />
              <StatusRow label="런처 설치됨" value={status?.launcher.installed ?? false} />
              <StatusRow label="앱 설치 폴더" value={status?.app.appDir} />
              <StatusRow label="앱 실행 파일" value={status?.app.exe} />
            </div>
          </section>
        )}
      </section>
    </main>
  );
}

export default App;
