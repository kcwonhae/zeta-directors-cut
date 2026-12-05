// =============================================================
// content.js — 제타 페이지 안에서 사이드 패널의 요청을 받는다.
//
// 메시지 종류
//   DC_PING           → { ok: true }
//   DC_GET_SELECTION  → { ok: true, text, truncated, pageTitle, url }   (사용자가 선택한 글자만)
//
// 사용자가 패널에서 [선택한 장면 가져오기]를 누를 때만 선택한 글자를 읽는다.
// 새 메시지를 추가하려면 switch에 case를 추가하고 sidepanel.js의 askZetaTab()으로 보낸다.
// =============================================================

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // 이 익스텐션이 보낸 메시지만 처리한다.
  if (sender.id !== chrome.runtime.id || !message || typeof message.type !== 'string') return;

  switch (message.type) {
    case 'DC_PING':
      sendResponse({ ok: true });
      break;
    case 'DC_GET_SELECTION':
      sendResponse(Object.assign({ ok: true }, ZetaAdapter.getSelectedScene()));
      break;
    default:
      break;
  }
});
