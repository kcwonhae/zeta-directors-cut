// =============================================================
// zeta-adapter.js — 제타 페이지에서 읽는 것은 모두 이 파일에 있다.
//
// 이 익스텐션이 제타 페이지에서 하는 일은 두 가지뿐이다.
//   1) 사용자가 마우스로 직접 선택(드래그)한 글자 읽기    → getSelectedScene()
//   2) 현재 페이지의 주소와 제목 알려 주기                 → getPageInfo()
// 대화 내용을 스스로 훑거나 모으지 않고, 제타 화면에 아무것도 쓰지 않는다.
//
// getSelectedScene()은 브라우저 표준 window.getSelection()만 사용한다.
// 제타의 HTML 구조(클래스 이름 등)에 의존하지 않으므로 화면 구조가 바뀌어도 동작한다.
// [미검증] 실제 제타 화면에서 글자 선택이 막혀 있는지(user-select: none 등)는 확인하지 않았다.
//          막혀 있다면 사용자가 글을 복사해 패널에 직접 붙여넣는 방식으로 대체된다.
//
// 이 파일은 일반 스크립트(모듈 아님)다. content.js가 아래 ZetaAdapter 객체를 그대로 사용한다.
// =============================================================

const ZetaAdapter = (() => {
  // 한 번에 가져올 최대 글자 수. 장면 하나를 참고하기에 충분하고, 대화 전체를 통째로 가져가는 것을 막는다.
  const MAX_SCENE_LENGTH = 2000;

  // 사용자가 선택한 글자를 돌려준다. 선택이 없으면 text가 빈 문자열이다.
  // 반환: { text, truncated, pageTitle, url }
  function getSelectedScene() {
    let text = (window.getSelection ? window.getSelection().toString() : '').trim();

    // 입력창(textarea, input) 안에서 선택한 글자는 getSelection()에 잡히지 않으므로 따로 읽는다.
    const active = document.activeElement;
    if (text === '' && active && typeof active.selectionStart === 'number' && active.selectionEnd > active.selectionStart) {
      text = active.value.slice(active.selectionStart, active.selectionEnd).trim();
    }

    const truncated = text.length > MAX_SCENE_LENGTH;
    return {
      text: truncated ? text.slice(0, MAX_SCENE_LENGTH) : text,
      truncated,
      pageTitle: document.title,
      url: location.href
    };
  }

  function getPageInfo() {
    return { pageTitle: document.title, url: location.href };
  }

  return { getSelectedScene, getPageInfo, MAX_SCENE_LENGTH };
})();
