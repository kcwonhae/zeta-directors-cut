// =============================================================
// scenario.js — 각본(작업본 시나리오) 편집과 조회.
//
// 다루는 것: 등장인물, 비밀, 에피소드(필수 사건·분기), 엔딩, 기본 정보.
// 모든 함수는 전달받은 scenario 객체를 직접 수정한다. 저장은 호출한 쪽이 한다.
//
// 비밀은 scenario.secrets 한 곳에서만 관리한다.
//   - 인물 화면의 "이 인물의 비밀" = secrets 중 ownerId가 그 인물인 것
//   - 에피소드의 "아직 공개되면 안 되는 정보" = getRestrictedSecrets()로 계산
// 같은 사실을 두 곳에 적지 않으므로 설정끼리 어긋나지 않는다.
// =============================================================

import { createId, findById, splitKeywords } from './common.js';

// ----- 등장인물 -----

export function addCharacter(scenario, name) {
  const character = { id: createId('c'), name: (name || '').trim() || '새 인물', role: '', personality: '', motivation: '' };
  scenario.characters.push(character);
  return character;
}

// 인물을 지우면 그 인물의 비밀은 "소유자 없음"으로 남긴다. (비밀 자체는 이야기 설정이므로)
export function removeCharacter(scenario, characterId) {
  scenario.characters = scenario.characters.filter(c => c.id !== characterId);
  for (const secret of scenario.secrets) {
    if (secret.ownerId === characterId) secret.ownerId = null;
  }
}

// ----- 비밀 -----

export function addSecret(scenario, ownerId) {
  const secret = { id: createId('s'), text: '', ownerId: ownerId || null, revealEpisodeId: null, keywords: [] };
  scenario.secrets.push(secret);
  return secret;
}

export function removeSecret(scenario, secretId) {
  scenario.secrets = scenario.secrets.filter(s => s.id !== secretId);
}

export function getSecretsOf(scenario, characterId) {
  return scenario.secrets.filter(secret => secret.ownerId === characterId);
}

// 이 에피소드에서 "아직 공개되면 안 되는" 비밀 목록.
// 규칙: 공개 회차가 없으면(미정) 모든 회차에서 비공개, 공개 회차가 이 에피소드보다 뒤면 비공개.
// 테스트 항목(screening.buildChecks)과 각본 화면이 이 함수를 쓴다.
// 공개 규칙을 바꾸려면 이 함수만 고치면 된다.
export function getRestrictedSecrets(scenario, episodeId) {
  const episodeIndex = getEpisodeIndex(scenario, episodeId);
  if (episodeIndex === -1) return [];
  return scenario.secrets.filter(secret => {
    if (secret.text.trim() === '') return false;
    if (!secret.revealEpisodeId) return true;
    const revealIndex = getEpisodeIndex(scenario, secret.revealEpisodeId);
    return revealIndex === -1 || revealIndex > episodeIndex;
  });
}

// ----- 에피소드 -----

export function addEpisode(scenario, title) {
  const episode = {
    id: createId('ep'),
    title: (title || '').trim() || '새 에피소드',
    opening: '',
    objective: '',
    requiredEvents: [],
    branches: [],
    nextCondition: ''
  };
  scenario.episodes.push(episode);
  return episode;
}

// 에피소드를 지우면 그 에피소드를 공개 회차로 가리키던 비밀은 "공개 시점 미정"이 된다.
export function removeEpisode(scenario, episodeId) {
  scenario.episodes = scenario.episodes.filter(e => e.id !== episodeId);
  for (const secret of scenario.secrets) {
    if (secret.revealEpisodeId === episodeId) secret.revealEpisodeId = null;
  }
}

// direction: -1(위로) 또는 1(아래로). 순서가 바뀌면 비밀 공개 규칙도 새 순서를 따른다.
export function moveEpisode(scenario, episodeId, direction) {
  const index = getEpisodeIndex(scenario, episodeId);
  const target = index + direction;
  if (index === -1 || target < 0 || target >= scenario.episodes.length) return false;
  const [episode] = scenario.episodes.splice(index, 1);
  scenario.episodes.splice(target, 0, episode);
  return true;
}

export function getEpisodeIndex(scenario, episodeId) {
  return scenario.episodes.findIndex(e => e.id === episodeId);
}

// "EP.02 사라진 투숙객". 에피소드가 없으면 "삭제된 에피소드".
export function getEpisodeLabel(scenario, episodeId) {
  const index = getEpisodeIndex(scenario, episodeId);
  if (index === -1) return '삭제된 에피소드';
  return formatEpisodeNumber(index) + ' ' + scenario.episodes[index].title;
}

export function formatEpisodeNumber(index) {
  return 'EP.' + String(index + 1).padStart(2, '0');
}

// 필수 사건(requiredEvents) 또는 분기(branches)에 항목을 추가한다.
// 필수 사건 = 작가가 지키고 싶은 이야기의 뼈대, 분기 = 플레이어가 고를 수 있는 부분.
export function addEpisodeItem(scenario, episodeId, listName) {
  const episode = findById(scenario.episodes, episodeId);
  if (!episode) return null;
  const item = listName === 'branches'
    ? { id: createId('b'), choice: '', outcome: '' }
    : { id: createId('ev'), text: '' };
  episode[listName].push(item);
  return item;
}

export function removeEpisodeItem(scenario, episodeId, listName, itemId) {
  const episode = findById(scenario.episodes, episodeId);
  if (!episode) return;
  episode[listName] = episode[listName].filter(item => item.id !== itemId);
}

// ----- 엔딩 -----

export function addEnding(scenario) {
  const ending = { id: createId('end'), title: '새 엔딩', condition: '' };
  scenario.endings.push(ending);
  return ending;
}

export function removeEnding(scenario, endingId) {
  scenario.endings = scenario.endings.filter(e => e.id !== endingId);
}

// ---------------------------------------------------------------
// 입력칸 하나의 값을 바꾼다.
// ---------------------------------------------------------------

// 각본 화면의 입력칸은 data-path="episodes/ep_1/title"처럼 경로를 가진다.
// 이 함수는 그 경로를 따라가 값을 바꾼다. 배열은 ID로 찾는다.
//   ['title']                                  → scenario.title
//   ['characters', 'c_1', 'name']              → 인물 c_1의 이름
//   ['episodes', 'ep_1', 'requiredEvents', 'ev_1', 'text']
//   ['secrets', 's_1', 'keywords']             → "열쇠, 창고" 글자를 배열로 바꿔 저장
// 반환: 성공하면 true. 경로가 잘못되면 false.
export function setScenarioField(scenario, path, value) {
  let target = scenario;
  for (let i = 0; i < path.length - 1; i++) {
    const key = path[i];
    target = Array.isArray(target) ? findById(target, key) : target[key];
    if (target === null || target === undefined) return false;
  }
  const field = path[path.length - 1];
  if (Array.isArray(target) || !(field in target) || field === 'id') return false;

  if (field === 'keywords') target[field] = splitKeywords(value);
  else if (field === 'ownerId' || field === 'revealEpisodeId') target[field] = value || null;
  else target[field] = typeof value === 'string' ? value : String(value);
  return true;
}
