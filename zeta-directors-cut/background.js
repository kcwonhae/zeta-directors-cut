// =============================================================
// background.js — 툴바 아이콘을 누르면 사이드 패널이 열리도록 설정한다. 그 외의 일은 하지 않는다.
// 서비스 워커는 언제든 꺼질 수 있으므로 여기에 상태를 두지 않는다.
// =============================================================

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch(error => console.error("[DIRECTOR'S CUT] 사이드 패널 설정 실패", error));
});
