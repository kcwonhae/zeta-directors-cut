// =============================================================
// demo.js — 데모 페이지 전용. 실제 사이드 패널에는 불러오지 않는다.
//
// sidepanel.js는 원래
//   1) chrome.tabs.query()로 활성 탭이 제타인지 확인하고
//   2) chrome.tabs.sendMessage()로 제타 탭의 content.js에 "선택한 글자"를 묻는다.
// 데모에서는 이 두 함수만 바꿔서
//   1) 활성 탭 = 가상의 제타 플롯 주소
//   2) 선택한 글자 = 이 페이지 왼쪽 연습용 대화에서 선택한 글자
// 로 동작하게 한다. 저장, 버전, 테스트 규칙은 실제 코드 그대로다.
// =============================================================

(() => {
  const DEMO_URL = 'https://zeta-ai.io/ko/plots/demo-hotel/chat';
  const MAX_SCENE_LENGTH = 2000; // content/zeta-adapter.js와 같은 제한

  // 패널의 버튼을 누르는 순간 선택이 풀릴 수 있어서, 대화 영역에서 마지막으로 선택한 글자를 기억해 둔다.
  let lastSelection = '';
  document.addEventListener('selectionchange', () => {
    const selection = window.getSelection();
    const text = selection ? selection.toString().trim() : '';
    const chat = document.querySelector('.demo-chat');
    if (text && chat && selection.anchorNode && chat.contains(selection.anchorNode)) lastSelection = text;
  });

  function replaceApi(namespace, name, implementation) {
    Object.defineProperty(namespace, name, { value: implementation, configurable: true, writable: true });
  }

  replaceApi(chrome.tabs, 'query', async () => [{ id: -1, url: DEMO_URL, title: '데모: 폭설 속의 호텔' }]);

  // content.js와 같은 메시지 규칙으로 응답한다.
  replaceApi(chrome.tabs, 'sendMessage', async (tabId, message) => {
    if (message.type === 'DC_PING') return { ok: true };
    if (message.type === 'DC_GET_SELECTION') {
      const text = lastSelection;
      return {
        ok: true,
        text: text.slice(0, MAX_SCENE_LENGTH),
        truncated: text.length > MAX_SCENE_LENGTH,
        pageTitle: '데모: 폭설 속의 호텔 (예시 대화)',
        url: DEMO_URL
      };
    }
    return undefined;
  });
})();
