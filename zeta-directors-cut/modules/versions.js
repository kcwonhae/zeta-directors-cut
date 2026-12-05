// =============================================================
// versions.js — 시나리오 버전 저장, 비교, 복원.
//
// 버전 = 그 시점 작업본 시나리오(project.scenario)의 복사본. 저장 후에는 절대 고치지 않는다.
// 테스트 결과(testRuns)는 versionId로 버전을 가리키므로,
// 작업본을 계속 고쳐도 "그때 무엇을 테스트했는지"가 남는다.
//
// 복원(restoreVersion)은 작업본만 바꾼다. 버전 목록, 테스트, 문제는 그대로다.
//
// 비교 항목을 추가하려면 FIELD_LABELS와 diffScenarios()의 해당 영역을 함께 고친다.
// =============================================================

import { createId, deepClone, findById } from './common.js';
import { getEpisodeLabel, formatEpisodeNumber } from './scenario.js';

export const VERSION_ERRORS = {
  NO_CHANGES: '직전 버전과 달라진 내용이 없어요.',
  VERSION_NOT_FOUND: '버전을 찾을 수 없어요.'
};

// 비교 결과에 보여 줄 항목 이름
export const FIELD_LABELS = {
  title: '작품명', genre: '장르', premise: '작품 소개', playerRole: '플레이어 역할', worldRules: '세계관 규칙',
  name: '이름', role: '역할', personality: '성격', motivation: '행동 동기',
  text: '내용', ownerId: '비밀을 가진 인물', revealEpisodeId: '공개 회차', keywords: '확인 키워드',
  opening: '시작 상황', objective: '플레이어 목표', nextCondition: '다음 회차 조건', order: '순서',
  choice: '선택', outcome: '전개', condition: '도달 조건', item: '항목'
};

const BASIC_FIELDS = ['title', 'genre', 'premise', 'playerRole', 'worldRules'];
const CHARACTER_FIELDS = ['name', 'role', 'personality', 'motivation'];
const SECRET_FIELDS = ['text', 'ownerId', 'revealEpisodeId', 'keywords'];
const EPISODE_FIELDS = ['title', 'opening', 'objective', 'nextCondition'];
const ENDING_FIELDS = ['title', 'condition'];

export function getLatestVersion(project) {
  return project.versions.length > 0 ? project.versions[project.versions.length - 1] : null;
}

export function findVersion(project, versionId) {
  return findById(project.versions, versionId);
}

// 작업본이 마지막 버전과 얼마나 다른지. 상단 바의 "v1 이후 3곳 수정됨"에 쓴다.
export function getWorkingCopyChanges(project) {
  const latest = getLatestVersion(project);
  if (!latest) return null;
  return diffScenarios(latest.scenario, project.scenario);
}

// 현재 작업본을 새 버전으로 저장한다.
// 호출 시점: REVISION 탭의 [vN 저장]
// 첫 버전은 항상 저장되고, 그다음부터는 달라진 내용이 있을 때만 저장된다.
export function saveVersion(project, note, now) {
  const latest = getLatestVersion(project);
  if (latest && diffScenarios(latest.scenario, project.scenario).length === 0) {
    return { ok: false, error: 'NO_CHANGES' };
  }
  const version = {
    id: createId('v'),
    number: latest ? latest.number + 1 : 1,
    note: (note || '').trim() || (latest ? '수정본' : '초기 시나리오'),
    createdAt: now,
    scenario: deepClone(project.scenario)
  };
  project.versions.push(version);
  return { ok: true, version };
}

// 버전의 내용을 작업본으로 되돌린다. 버전·테스트·문제 기록은 건드리지 않는다.
// 되돌린 뒤 저장하면 새 버전 번호가 붙는다. (과거 번호를 다시 쓰지 않음)
export function restoreVersion(project, versionId) {
  const version = findVersion(project, versionId);
  if (!version) return { ok: false, error: 'VERSION_NOT_FOUND' };
  project.scenario = deepClone(version.scenario);
  return { ok: true };
}

// ---------------------------------------------------------------
// 비교
// ---------------------------------------------------------------

// 두 시나리오를 비교해 바뀐 점 목록을 돌려준다.
// 반환 항목: { key, area, itemId, parentId, itemLabel, field, fieldLabel, kind, before, after }
//   kind: 'added' | 'removed' | 'changed' | 'moved'
//   before/after: 화면에 그대로 보여 줄 글자 (인물 ID → 이름, 회차 ID → "EP.04 지하실의 비밀")
export function diffScenarios(before, after) {
  const changes = [];

  for (const field of BASIC_FIELDS) {
    if (before[field] !== after[field]) {
      changes.push(change('basics', null, null, '기본 정보', field, 'changed', before[field], after[field]));
    }
  }

  diffList(changes, 'characters', before.characters, after.characters, CHARACTER_FIELDS,
    c => '인물 ' + (c.name || '이름 없음'), value => value);

  diffList(changes, 'secrets', before.secrets, after.secrets, SECRET_FIELDS,
    s => '비밀 ' + shorten(s.text), (value, field, side) => formatSecretField(value, field, side === 'before' ? before : after));

  diffList(changes, 'episodes', before.episodes, after.episodes, EPISODE_FIELDS,
    e => episodeLabelIn(after, before, e.id), value => value);
  diffEpisodeOrder(changes, before, after);

  for (const episode of after.episodes) {
    const old = findById(before.episodes, episode.id);
    if (!old) continue;
    const parentLabel = episodeLabelIn(after, before, episode.id);
    diffList(changes, 'events', old.requiredEvents, episode.requiredEvents, ['text'],
      () => parentLabel + ' > 필수 사건', value => value, episode.id);
    diffList(changes, 'branches', old.branches, episode.branches, ['choice', 'outcome'],
      () => parentLabel + ' > 분기', value => value, episode.id);
  }

  diffList(changes, 'endings', before.endings, after.endings, ENDING_FIELDS,
    e => '엔딩 ' + (e.title || '이름 없음'), value => value);

  return changes;
}

// ID가 있는 목록 두 개를 비교한다. 추가·삭제는 항목 단위로, 수정은 필드 단위로 기록한다.
function diffList(changes, area, beforeList, afterList, fields, labelOf, format, parentId) {
  for (const item of afterList) {
    const old = findById(beforeList, item.id);
    if (!old) {
      changes.push(change(area, item.id, parentId, labelOf(item), 'item', 'added', '', summarize(item, fields, format, 'after')));
      continue;
    }
    for (const field of fields) {
      const a = JSON.stringify(old[field]);
      const b = JSON.stringify(item[field]);
      if (a !== b) {
        changes.push(change(area, item.id, parentId, labelOf(item), field, 'changed', format(old[field], field, 'before'), format(item[field], field, 'after')));
      }
    }
  }
  for (const old of beforeList) {
    if (!findById(afterList, old.id)) {
      changes.push(change(area, old.id, parentId, labelOf(old), 'item', 'removed', summarize(old, fields, format, 'before'), ''));
    }
  }
}

// 두 시나리오에 모두 있는 에피소드끼리의 순서가 바뀌었는지 본다.
// (새 에피소드를 앞에 끼워 넣어 번호만 밀린 경우는 "순서 변경"으로 치지 않는다)
function diffEpisodeOrder(changes, before, after) {
  const commonBefore = before.episodes.map(e => e.id).filter(id => findById(after.episodes, id));
  const commonAfter = after.episodes.map(e => e.id).filter(id => findById(before.episodes, id));
  commonAfter.forEach((id, index) => {
    if (commonBefore[index] !== id) {
      const beforeIndex = before.episodes.findIndex(e => e.id === id);
      const afterIndex = after.episodes.findIndex(e => e.id === id);
      changes.push(change('episodes', id, null, episodeLabelIn(after, before, id), 'order', 'moved',
        formatEpisodeNumber(beforeIndex), formatEpisodeNumber(afterIndex)));
    }
  });
}

function change(area, itemId, parentId, itemLabel, field, kind, before, after) {
  return {
    key: [area, itemId || '-', field].join(':'),
    area, itemId, parentId: parentId || null, itemLabel, field,
    fieldLabel: FIELD_LABELS[field] || field,
    kind,
    before: before === null || before === undefined ? '' : String(before),
    after: after === null || after === undefined ? '' : String(after)
  };
}

function summarize(item, fields, format, side) {
  return fields.map(field => format(item[field], field, side)).filter(Boolean).join(' / ');
}

function formatSecretField(value, field, scenario) {
  if (field === 'ownerId') {
    const owner = value ? findById(scenario.characters, value) : null;
    return owner ? owner.name : '없음';
  }
  if (field === 'revealEpisodeId') return value ? getEpisodeLabel(scenario, value) : '미정';
  if (field === 'keywords') return value.join(', ');
  return value;
}

function episodeLabelIn(primary, fallback, episodeId) {
  const label = getEpisodeLabel(primary, episodeId);
  return label === '삭제된 에피소드' ? getEpisodeLabel(fallback, episodeId) : label;
}

function shorten(text) {
  const t = (text || '').trim();
  if (t === '') return '(내용 없음)';
  return t.length > 18 ? t.slice(0, 18) + '…' : t;
}

// 각본 화면의 여백 수정 표시(*)에 쓸, 바뀐 항목 ID 묶음.
// 필수 사건·분기가 바뀌면 그 에피소드도 바뀐 것으로 표시한다.
export function getChangedIds(changes) {
  const ids = new Set();
  for (const item of changes) {
    if (item.itemId) ids.add(item.itemId);
    if (item.parentId) ids.add(item.parentId);
    if (item.area === 'basics') ids.add('basics:' + item.field);
  }
  return ids;
}
