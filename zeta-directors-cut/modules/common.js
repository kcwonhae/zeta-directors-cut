// =============================================================
// common.js — 여러 모듈이 함께 쓰는 작은 도우미 함수.
// chrome API를 쓰지 않으므로 node 테스트에서도 그대로 불러온다.
// =============================================================

// 짧고 겹치지 않는 ID. 예: ep_lq3k9x1a2b
export function createId(prefix) {
  return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

// 깊은 복사. 버전 저장처럼 "그 시점의 내용을 그대로 보관"해야 할 때 쓴다.
// 저장 데이터는 모두 JSON으로 표현 가능한 값이라 JSON 왕복으로 충분하다.
export function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function toArray(value) {
  return Array.isArray(value) ? value : [];
}

export function toText(value) {
  return typeof value === 'string' ? value : '';
}

export function toStringArray(value) {
  return toArray(value).filter(item => typeof item === 'string');
}

export function findById(list, id) {
  return list.find(item => item.id === id) || null;
}

// "열쇠, 지하 창고" → ["열쇠", "지하 창고"]  (빈 항목, 중복 제거)
export function splitKeywords(text) {
  const words = toText(text).split(/[,，、\n]/).map(word => word.trim()).filter(Boolean);
  return words.filter((word, index) => words.indexOf(word) === index);
}
