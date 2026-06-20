import { useMemo, useState } from "react";

type TabId = "home" | "library" | "settings";

const tabs: Array<{ id: TabId; label: string; title: string; body: string }> = [
  {
    id: "home",
    label: "Home",
    title: "런처 홈",
    body: "앱 실행 버튼과 기본 상태를 확인하는 첫 화면입니다.",
  },
  {
    id: "library",
    label: "Apps",
    title: "앱 목록",
    body: "나중에 서버에서 내려받은 앱이나 캐릭터 목록이 들어갈 자리입니다.",
  },
  {
    id: "settings",
    label: "Settings",
    title: "설정",
    body: "실행 경로, 버전, 업데이트 옵션 같은 항목을 배치할 자리입니다.",
  },
];

function App() {
  const [activeTab, setActiveTab] = useState<TabId>("home");
  const [lastAction, setLastAction] = useState("아직 실행된 동작이 없습니다.");

  const currentTab = useMemo(() => tabs.find((tab) => tab.id === activeTab) ?? tabs[0], [activeTab]);

  const handleLaunchClick = () => {
    setLastAction("실행 버튼이 눌렸습니다. 실제 실행 로직은 아직 연결하지 않았습니다.");
  };

  const handleQuitClick = () => {
    window.launcher?.quit();
  };

  return (
    <main className="launcher-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">G</span>
          <div>
            <strong>GigaChad Within</strong>
            <span>Launcher Draft</span>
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
            <p className="eyebrow">Prototype</p>
            <h1>{currentTab.title}</h1>
          </div>
          <button className="secondary-button" type="button" onClick={handleQuitClick}>
            종료
          </button>
        </header>

        <section className="panel" aria-live="polite">
          <div>
            <p className="panel-label">현재 탭</p>
            <h2>{currentTab.label}</h2>
            <p>{currentTab.body}</p>
          </div>

          <div className="action-row">
            <button className="primary-button" type="button" onClick={handleLaunchClick}>
              앱 실행
            </button>
            <span>{lastAction}</span>
          </div>
        </section>
      </section>
    </main>
  );
}

export default App;
