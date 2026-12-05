// =============================================================
// zeta-page.js — 제타 페이지 주소에서 알 수 있는 것.
//
// [부분 확인] 플롯 소개 페이지 주소가 https://zeta-ai.io/ko/plots/<uuid>/profile 형태인 것은
//            공개된 링크에서 확인했다. 대화방 주소 형태는 확인하지 못했다.
// 주소 규칙이 다르면 이 파일과 manifest.json의 host_permissions만 고치면 된다.
// =============================================================

export const ZETA_HOSTS = ['zeta-ai.io', 'www.zeta-ai.io'];

export function isZetaUrl(url) {
  try {
    return ZETA_HOSTS.includes(new URL(url).hostname);
  } catch (error) {
    return false;
  }
}

// /plots/<id>/... 에서 플롯 ID를 꺼낸다. 없으면 null.
export function getPlotIdFromUrl(url) {
  if (!isZetaUrl(url)) return null;
  const match = new URL(url).pathname.match(/\/plots\/([0-9a-zA-Z-]+)/);
  return match ? match[1] : null;
}
