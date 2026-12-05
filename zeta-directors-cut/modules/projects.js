// =============================================================
// projects.js — 작품(project)의 기본 형태, 아이디어 기록, 내보내기·가져오기.
//
// 작품 구조 (자세한 설명: docs/DEVELOPMENT.md "데이터 구조")
//   scenario   작업본. 각본 탭에서 고치는 대상. 버전은 이것의 복사본이다.
//   brief      AI와 쓰기에서 정하는 방향(분위기, 갈등, 결말 방식). 설계 의도라 버전에 넣지 않는다.
//   ideas      아이디어 메모 (+ 참고 장면). 시나리오와 분리되어 버전에 포함되지 않는다.
//   versions   저장된 시나리오 복사본. 저장 후에는 바뀌지 않는다.
//   testRuns   어느 버전의 어느 에피소드를 테스트했는지와 결과
//   issues     테스트에서 발견한 문제
//
// 저장 필드를 추가할 때: createProject()/createEmptyScenario()에 기본값,
// normalizeProject()에 복구 규칙을 함께 추가한다.
// =============================================================

import { createId, deepClone, isPlainObject, toArray, toText, toStringArray } from './common.js';

export const SCHEMA_VERSION = 1;
export const EXPORT_FORMAT = 'zeta-directors-cut';

export function createEmptyScenario(title) {
  return {
    title: title || '제목 없는 작품',
    genre: '',
    premise: '',
    playerRole: '',
    worldRules: '',
    characters: [],
    secrets: [],
    episodes: [],
    endings: []
  };
}

// 새 작품. 사이드 패널의 [새 작품]에서 호출된다.
export function createProject(title, now) {
  return {
    schemaVersion: SCHEMA_VERSION,
    id: createId('p'),
    createdAt: now,
    updatedAt: now,
    scenario: createEmptyScenario(title),
    brief: { mood: '', conflict: '', endingStyle: '' },
    ideas: [],
    versions: [],
    testRuns: [],
    issues: []
  };
}

// ---------------------------------------------------------------
// 아이디어 (Inspiration)
// ---------------------------------------------------------------

// 아이디어를 추가한다.
// reference는 제타 화면 등에서 사용자가 직접 선택해 가져온 "참고 장면"이다.
// 다른 사람의 작품일 수 있으므로 note(내 아이디어)와 분리해 저장하고,
// AI 요청문(ai-bridge.js)과 제타용 복사 텍스트(zeta-export.js)에는 넣지 않는다.
export function addIdea(project, fields, now) {
  const idea = {
    id: createId('i'),
    title: toText(fields.title).trim() || '제목 없는 아이디어',
    genre: toText(fields.genre).trim(),
    note: toText(fields.note).trim(),
    reference: normalizeReference(fields.reference),
    createdAt: now
  };
  project.ideas.unshift(idea);
  return idea;
}

export function updateIdea(project, ideaId, fields) {
  const idea = project.ideas.find(item => item.id === ideaId);
  if (!idea) return false;
  if (fields.title !== undefined) idea.title = toText(fields.title).trim() || idea.title;
  if (fields.genre !== undefined) idea.genre = toText(fields.genre).trim();
  if (fields.note !== undefined) idea.note = toText(fields.note).trim();
  if (fields.removeReference) idea.reference = null;
  return true;
}

export function deleteIdea(project, ideaId) {
  const before = project.ideas.length;
  project.ideas = project.ideas.filter(item => item.id !== ideaId);
  return project.ideas.length !== before;
}

function normalizeReference(raw) {
  if (!isPlainObject(raw) || toText(raw.text).trim() === '') return null;
  return {
    text: toText(raw.text).trim(),
    pageTitle: toText(raw.pageTitle),
    url: toText(raw.url),
    capturedAt: typeof raw.capturedAt === 'number' ? raw.capturedAt : 0
  };
}

// ---------------------------------------------------------------
// 저장 데이터 복구
// ---------------------------------------------------------------

// 저장소나 가져온 JSON에서 읽은 값을 안전한 형태로 정리한다.
// 빠진 필드는 기본값으로 채우고, ID가 없는 항목은 버린다.
// 호출 시점: storage.loadProject(), parseProjectImport()
export function normalizeProject(raw, now) {
  if (!isPlainObject(raw) || typeof raw.id !== 'string') return null;

  const project = createProject('', now);
  project.id = raw.id;
  project.createdAt = typeof raw.createdAt === 'number' ? raw.createdAt : now;
  project.updatedAt = typeof raw.updatedAt === 'number' ? raw.updatedAt : now;
  project.scenario = normalizeScenario(raw.scenario);
  const brief = isPlainObject(raw.brief) ? raw.brief : {};
  project.brief = { mood: toText(brief.mood), conflict: toText(brief.conflict), endingStyle: toText(brief.endingStyle) };

  project.ideas = toArray(raw.ideas).filter(hasId).map(idea => ({
    id: idea.id,
    title: toText(idea.title) || '제목 없는 아이디어',
    genre: toText(idea.genre),
    note: toText(idea.note),
    reference: normalizeReference(idea.reference),
    createdAt: typeof idea.createdAt === 'number' ? idea.createdAt : 0
  }));

  project.versions = toArray(raw.versions).filter(hasId).map((version, index) => ({
    id: version.id,
    number: typeof version.number === 'number' ? version.number : index + 1,
    note: toText(version.note),
    createdAt: typeof version.createdAt === 'number' ? version.createdAt : 0,
    scenario: normalizeScenario(version.scenario)
  }));

  project.testRuns = toArray(raw.testRuns).filter(hasId).map(run => ({
    id: run.id,
    versionId: toText(run.versionId),
    episodeId: toText(run.episodeId),
    focusBranchId: toText(run.focusBranchId) || null,
    playUrl: toText(run.playUrl),
    createdAt: typeof run.createdAt === 'number' ? run.createdAt : 0,
    excerpt: toText(run.excerpt),
    checks: toArray(run.checks).filter(hasId).map(check => ({
      id: check.id,
      kind: toText(check.kind),
      refId: toText(check.refId),
      label: toText(check.label),
      result: ['unchecked', 'pass', 'issue'].includes(check.result) ? check.result : 'unchecked',
      note: toText(check.note)
    }))
  }));

  project.issues = toArray(raw.issues).filter(hasId).map(issue => ({
    id: issue.id,
    testRunId: toText(issue.testRunId),
    checkId: toText(issue.checkId),
    checkKind: toText(issue.checkKind),
    checkRefId: toText(issue.checkRefId),
    versionId: toText(issue.versionId),
    episodeId: toText(issue.episodeId),
    type: toText(issue.type) || 'other',
    expected: toText(issue.expected),
    actual: toText(issue.actual),
    related: toArray(issue.related).filter(isPlainObject).map(r => ({ kind: toText(r.kind), id: toText(r.id) })),
    fixNote: toText(issue.fixNote),
    status: ['open', 'needs-retest', 'verified'].includes(issue.status) ? issue.status : 'open',
    fixedInVersionId: toText(issue.fixedInVersionId) || null,
    verifiedByTestRunId: toText(issue.verifiedByTestRunId) || null,
    createdAt: typeof issue.createdAt === 'number' ? issue.createdAt : 0,
    history: toArray(issue.history).filter(isPlainObject).map(entry => ({
      event: toText(entry.event), versionId: toText(entry.versionId), testRunId: toText(entry.testRunId) || null,
      at: typeof entry.at === 'number' ? entry.at : 0
    }))
  }));

  return project;
}

export function normalizeScenario(raw) {
  const source = isPlainObject(raw) ? raw : {};
  const scenario = createEmptyScenario(toText(source.title) || '제목 없는 작품');
  scenario.genre = toText(source.genre);
  scenario.premise = toText(source.premise);
  scenario.playerRole = toText(source.playerRole);
  scenario.worldRules = toText(source.worldRules);

  scenario.characters = toArray(source.characters).filter(hasId).map(c => ({
    id: c.id, name: toText(c.name), role: toText(c.role), personality: toText(c.personality), motivation: toText(c.motivation)
  }));
  scenario.secrets = toArray(source.secrets).filter(hasId).map(s => ({
    id: s.id,
    text: toText(s.text),
    ownerId: toText(s.ownerId) || null,
    revealEpisodeId: toText(s.revealEpisodeId) || null,
    keywords: toStringArray(s.keywords)
  }));
  scenario.episodes = toArray(source.episodes).filter(hasId).map(e => ({
    id: e.id,
    title: toText(e.title),
    opening: toText(e.opening),
    objective: toText(e.objective),
    requiredEvents: toArray(e.requiredEvents).filter(hasId).map(ev => ({ id: ev.id, text: toText(ev.text) })),
    branches: toArray(e.branches).filter(hasId).map(b => ({ id: b.id, choice: toText(b.choice), outcome: toText(b.outcome) })),
    nextCondition: toText(e.nextCondition)
  }));
  scenario.endings = toArray(source.endings).filter(hasId).map(end => ({
    id: end.id, title: toText(end.title), condition: toText(end.condition)
  }));
  return scenario;
}

function hasId(item) {
  return isPlainObject(item) && typeof item.id === 'string' && item.id !== '';
}

// ---------------------------------------------------------------
// 내보내기 / 가져오기 (JSON 파일)
// ---------------------------------------------------------------

// 작품 전체를 JSON 문자열로 만든다. 백업과 다른 브라우저로 옮기기용이다.
// options.includeReferences가 false면 아이디어의 참고 장면(다른 사람의 글일 수 있음)을 뺀다.
export function serializeProject(project, options, now) {
  const copy = deepClone(project);
  if (!options || options.includeReferences !== true) {
    copy.ideas = copy.ideas.map(idea => Object.assign(idea, { reference: null }));
  }
  return JSON.stringify({ format: EXPORT_FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt: now, project: copy }, null, 2);
}

export const IMPORT_ERRORS = {
  INVALID_JSON: 'JSON 형식이 아니에요. 내보낸 파일을 그대로 선택해 주세요.',
  WRONG_FORMAT: 'ZETA: DIRECTOR\'S CUT에서 내보낸 작품 파일이 아니에요.',
  BROKEN_PROJECT: '작품 데이터가 손상되어 가져올 수 없어요.'
};

// 내보낸 JSON을 작품으로 되돌린다. 기존 작품을 덮어쓰지 않도록 항상 새 ID를 붙인다.
// 반환: { ok: true, project } 또는 { ok: false, error }
export function parseProjectImport(text, now) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { ok: false, error: 'INVALID_JSON' };
  }
  if (!isPlainObject(parsed) || parsed.format !== EXPORT_FORMAT) return { ok: false, error: 'WRONG_FORMAT' };

  const project = normalizeProject(parsed.project, now);
  if (!project) return { ok: false, error: 'BROKEN_PROJECT' };

  project.id = createId('p');
  project.updatedAt = now;
  return { ok: true, project: project };
}
