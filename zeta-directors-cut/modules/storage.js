// =============================================================
// storage.js — chrome.storage.local 읽기/쓰기를 한곳에서 관리한다.
//
// 저장 키
//   dc:index           작품 목록 [{ id, title, updatedAt }]  (작품 선택 메뉴용, 가볍게)
//   dc:project:<id>    작품 하나의 전체 데이터
//   dc:active          마지막으로 연 작품 ID
//
// 작품마다 키가 따로라서 작품끼리 데이터가 섞이지 않는다.
// 다른 파일은 chrome.storage를 직접 쓰지 않고 이 파일의 함수만 쓴다.
// storageArea 인자는 테스트에서 가짜 저장소를 넣기 위한 것이다. (생략하면 chrome.storage.local)
// =============================================================

import { normalizeProject } from './projects.js';

const INDEX_KEY = 'dc:index';
const ACTIVE_KEY = 'dc:active';
const PROJECT_PREFIX = 'dc:project:';

function area(storageArea) {
  return storageArea || chrome.storage.local;
}

export function toProjectKey(projectId) {
  return PROJECT_PREFIX + projectId;
}

export async function loadIndex(storageArea) {
  const stored = await area(storageArea).get(INDEX_KEY);
  const list = Array.isArray(stored[INDEX_KEY]) ? stored[INDEX_KEY] : [];
  return list.filter(item => item && typeof item.id === 'string');
}

// 작품을 불러온다. 없거나 손상되어 복구할 수 없으면 null.
export async function loadProject(projectId, storageArea) {
  const key = toProjectKey(projectId);
  const stored = await area(storageArea).get(key);
  return normalizeProject(stored[key], Date.now());
}

// 작품을 저장하고 목록도 갱신한다.
// 호출 시점: sidepanel.js의 saveNow() (상태를 바꾼 뒤 잠시 모아서 저장)
export async function saveProject(project, storageArea) {
  project.updatedAt = Date.now();
  const index = await loadIndex(storageArea);
  const entry = { id: project.id, title: project.scenario.title, updatedAt: project.updatedAt };
  const nextIndex = [entry].concat(index.filter(item => item.id !== project.id));
  await area(storageArea).set({ [toProjectKey(project.id)]: project, [INDEX_KEY]: nextIndex });
}

export async function deleteProject(projectId, storageArea) {
  const index = await loadIndex(storageArea);
  await area(storageArea).remove(toProjectKey(projectId));
  await area(storageArea).set({ [INDEX_KEY]: index.filter(item => item.id !== projectId) });
}

export async function loadActiveProjectId(storageArea) {
  const stored = await area(storageArea).get(ACTIVE_KEY);
  return typeof stored[ACTIVE_KEY] === 'string' ? stored[ACTIVE_KEY] : null;
}

export async function saveActiveProjectId(projectId, storageArea) {
  await area(storageArea).set({ [ACTIVE_KEY]: projectId });
}
