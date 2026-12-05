// =============================================================
// ai-bridge.js — 외부 AI(ChatGPT, Claude 등)와 주고받는 "기본 모드".
//
// 이 익스텐션은 AI 모델을 직접 호출하지 않는다.
//   1) buildCreativeRequest(): 작가가 정한 방향으로 구조화된 요청문을 만든다 → 사용자가 복사해 AI에 붙여넣음
//   2) parseAiResult():        AI가 돌려준 JSON을 검증해 "제안" 목록으로 바꾼다
//   3) applyProposal():        사용자가 고른 제안만 작업본 시나리오에 추가한다 (기존 내용은 덮어쓰지 않음)
//
// 요청문에는 사용자가 직접 쓴 내용(시나리오, 아이디어 메모)만 넣는다.
// 아이디어의 "참고 장면"(다른 사람의 작품일 수 있음)은 넣지 않는다.
//
// AI 결과 형식을 바꾸려면: 요청문의 RESULT_FORMAT_EXAMPLE과 parseAiResult()의 검증 규칙을 함께 고친다.
// =============================================================

import { createId, isPlainObject, toArray, toText } from './common.js';
import { addCharacter, addEpisode, addEnding, formatEpisodeNumber } from './scenario.js';

// 무엇을 도와 달라고 할지. 요청 화면의 선택지가 된다.
export const REQUEST_FOCUSES = [
  { id: 'outline', label: '전체 구성', instruction: '등장인물, 비밀, 에피소드 구성, 엔딩을 제안해 주세요.' },
  { id: 'characters', label: '인물과 비밀', instruction: '등장인물과 관계, 인물별 행동 동기와 비밀을 제안해 주세요. episodes와 endings는 빈 배열로 두세요.' },
  { id: 'episodes', label: '회차와 분기', instruction: '회차별 구성과 각 회차의 필수 사건, 선택에 따른 분기를 제안해 주세요. characters는 빈 배열로 두세요.' },
  { id: 'review', label: '설정 점검', instruction: '현재 설정에서 충돌하거나 어색한 부분을 conflicts에 적어 주세요. 다른 배열은 비워 두세요.' }
];

const RESULT_FORMAT_EXAMPLE = {
  premise: '작품 소개 (선택)',
  worldRules: '세계관 규칙 (선택)',
  characters: [{ name: '이름', role: '역할', personality: '성격', motivation: '행동 동기' }],
  secrets: [{ text: '비밀 내용', owner: '비밀을 가진 인물 이름 (없으면 빈 문자열)', revealEpisode: 4, keywords: ['응답에서 찾을 단어'] }],
  episodes: [{
    title: '회차 제목',
    opening: '시작 상황',
    objective: '플레이어 목표',
    requiredEvents: ['반드시 일어나야 하는 사건'],
    branches: [{ choice: '플레이어의 선택', outcome: '그에 따른 전개' }],
    nextCondition: '다음 회차로 넘어가는 조건'
  }],
  endings: [{ title: '엔딩 이름', condition: '도달 조건' }],
  conflicts: ['설정 충돌 가능성']
};

// ---------------------------------------------------------------
// 1. 요청문 만들기
// ---------------------------------------------------------------

// 호출 시점: STUDIO > AI와 쓰기에서 [요청문 복사]
// 입력: project(작업본 시나리오, brief, 아이디어), focusId(REQUEST_FOCUSES의 id)
// 반환: AI에 붙여넣을 문자열
export function buildCreativeRequest(project, focusId) {
  const focus = REQUEST_FOCUSES.find(item => item.id === focusId) || REQUEST_FOCUSES[0];
  const scenario = project.scenario;
  const brief = project.brief || {};
  const lines = [];

  lines.push('당신은 인터랙티브 스토리 작가를 돕는 공동 작가입니다. 결정은 작가가 합니다. 아래 작가의 방향을 바탕으로 제안만 해 주세요.');
  lines.push('');
  lines.push('## 작가가 정한 방향');
  pushIfFilled(lines, '작품명', scenario.title);
  pushIfFilled(lines, '장르', scenario.genre);
  pushIfFilled(lines, '분위기', brief.mood);
  pushIfFilled(lines, '핵심 아이디어', scenario.premise);
  pushIfFilled(lines, '플레이어의 역할', scenario.playerRole);
  pushIfFilled(lines, '주요 갈등', brief.conflict);
  pushIfFilled(lines, '결말 방식', brief.endingStyle);
  pushIfFilled(lines, '세계관 규칙', scenario.worldRules);

  const ownNotes = project.ideas.filter(idea => idea.note.trim() !== '').map(idea => '- ' + idea.title + ': ' + idea.note);
  if (ownNotes.length > 0) {
    lines.push('', '## 작가의 아이디어 메모');
    lines.push(...ownNotes);
  }

  if (scenario.characters.length > 0) {
    lines.push('', '## 이미 정한 등장인물 (바꾸지 말고 참고만)');
    for (const c of scenario.characters) lines.push('- ' + c.name + (c.role ? ' (' + c.role + ')' : ''));
  }
  if (scenario.episodes.length > 0) {
    lines.push('', '## 이미 정한 회차 (새 회차는 이 뒤에 이어집니다)');
    scenario.episodes.forEach((e, index) => lines.push('- ' + formatEpisodeNumber(index) + ' ' + e.title));
  }

  lines.push('', '## 요청', focus.instruction);
  lines.push('');
  lines.push('## 답변 형식');
  lines.push('설명 없이 아래 형식의 JSON 하나만 답해 주세요. 쓰지 않는 항목은 빈 문자열이나 빈 배열로 두세요.');
  lines.push('revealEpisode는 그 비밀이 처음 공개되어도 되는 회차 번호입니다 (기존 회차를 포함한 전체 번호, 공개하지 않으면 null).');
  lines.push(JSON.stringify(RESULT_FORMAT_EXAMPLE, null, 2));
  return lines.join('\n');
}

function pushIfFilled(lines, label, value) {
  if (toText(value).trim() !== '') lines.push('- ' + label + ': ' + value.trim());
}

// ---------------------------------------------------------------
// 2. AI 결과 검증
// ---------------------------------------------------------------

export const PARSE_ERRORS = {
  EMPTY: 'AI 결과를 붙여넣어 주세요.',
  NO_JSON: 'JSON을 찾지 못했어요. AI에게 "JSON 하나만 답해 달라"고 다시 요청해 보세요.',
  INVALID_JSON: 'JSON 형식이 올바르지 않아요.',
  NOT_OBJECT: 'JSON의 맨 바깥이 { } 객체여야 해요.',
  NOTHING_USABLE: '가져올 수 있는 항목이 없어요.'
};

const KNOWN_KEYS = ['premise', 'worldRules', 'characters', 'secrets', 'episodes', 'endings', 'conflicts'];

// AI가 돌려준 글에서 JSON을 꺼내 검증한다.
// 반환: { ok, proposal, warnings, error, detail }
//   proposal.characters[] 등 각 항목에는 고르기용 pid가 붙는다.
//   잘못된 항목은 버리고 warnings에 이유를 남긴다. (전체를 실패시키지 않음)
export function parseAiResult(text) {
  const source = toText(text).trim();
  if (source === '') return failure('EMPTY');

  const jsonText = extractJsonText(source);
  if (jsonText === null) return failure('NO_JSON');

  let raw;
  try {
    raw = JSON.parse(jsonText);
  } catch (error) {
    return failure('INVALID_JSON', error.message);
  }
  if (!isPlainObject(raw)) return failure('NOT_OBJECT');

  const warnings = [];
  for (const key of Object.keys(raw)) {
    if (!KNOWN_KEYS.includes(key)) warnings.push("알 수 없는 항목 '" + key + "'는 무시했어요.");
  }

  let counter = 0;
  const nextPid = () => 'pr_' + (++counter);

  const proposal = {
    premise: toText(raw.premise).trim(),
    worldRules: toText(raw.worldRules).trim(),
    characters: collectItems(raw.characters, 'characters', warnings, item => {
      const name = toText(item.name).trim();
      if (!name) return null;
      return { pid: nextPid(), name, role: str(item.role), personality: str(item.personality), motivation: str(item.motivation) };
    }),
    secrets: collectItems(raw.secrets, 'secrets', warnings, item => {
      const secretText = toText(item.text).trim();
      if (!secretText) return null;
      return {
        pid: nextPid(),
        text: secretText,
        owner: str(item.owner),
        revealEpisode: parseEpisodeNumber(item.revealEpisode),
        keywords: toArray(item.keywords).map(toText).map(k => k.trim()).filter(Boolean)
      };
    }),
    episodes: collectItems(raw.episodes, 'episodes', warnings, item => {
      const title = toText(item.title).trim();
      if (!title) return null;
      return {
        pid: nextPid(),
        title,
        opening: str(item.opening),
        objective: str(item.objective),
        requiredEvents: toArray(item.requiredEvents).map(toText).map(t => t.trim()).filter(Boolean),
        branches: toArray(item.branches).filter(isPlainObject)
          .map(b => ({ choice: str(b.choice), outcome: str(b.outcome) }))
          .filter(b => b.choice !== ''),
        nextCondition: str(item.nextCondition)
      };
    }),
    endings: collectItems(raw.endings, 'endings', warnings, item => {
      const title = toText(item.title).trim();
      if (!title) return null;
      return { pid: nextPid(), title, condition: str(item.condition) };
    }),
    conflicts: toArray(raw.conflicts).map(toText).map(t => t.trim()).filter(Boolean)
  };

  const usable = proposal.premise || proposal.worldRules || proposal.characters.length || proposal.secrets.length
    || proposal.episodes.length || proposal.endings.length || proposal.conflicts.length;
  if (!usable) return failure('NOTHING_USABLE');

  return { ok: true, proposal, warnings };
}

// ```json ... ``` 코드 블록이 있으면 그 안을, 없으면 첫 { 부터 마지막 } 까지를 꺼낸다.
// AI가 JSON 앞뒤에 설명을 붙이는 경우가 많기 때문이다.
export function extractJsonText(source) {
  const fenced = source.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1].includes('{')) return fenced[1].trim();
  const start = source.indexOf('{');
  const end = source.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  return source.slice(start, end + 1);
}

function collectItems(value, listName, warnings, convert) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    warnings.push(listName + '가 배열이 아니어서 무시했어요.');
    return [];
  }
  const items = [];
  value.forEach((item, index) => {
    const converted = isPlainObject(item) ? convert(item) : null;
    if (converted) items.push(converted);
    else warnings.push(listName + ' ' + (index + 1) + '번째 항목은 필수 내용이 없어 건너뛰었어요.');
  });
  return items;
}

// 4, "4", "EP.04", "4화" → 4.  null, "", 이상한 값 → null
function parseEpisodeNumber(value) {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) return value;
  const match = toText(value).match(/\d+/);
  return match ? Number(match[0]) : null;
}

function str(value) {
  return toText(value).trim();
}

function failure(code, detail) {
  return { ok: false, error: code, detail: detail || '' };
}

// ---------------------------------------------------------------
// 3. 고른 제안만 작업본에 반영
// ---------------------------------------------------------------

// 호출 시점: AI 결과 검토 화면에서 [고른 항목 반영]
// selectedPids: 사용자가 체크한 제안 ID 배열. 'premise', 'worldRules'는 글자 그대로 ID로 쓴다.
//
// 반영 순서가 중요하다.
//   인물 → 에피소드 → 비밀(인물 이름과 회차 번호를 ID로 바꿔야 하므로) → 엔딩
// 기존 내용은 바꾸지 않고 추가만 한다. 작품 소개·세계관은 비어 있으면 채우고, 있으면 뒤에 덧붙인다.
// 반환: { added: { characters, episodes, secrets, endings }, warnings }
export function applyProposal(scenario, proposal, selectedPids) {
  const selected = new Set(selectedPids);
  const added = { characters: 0, episodes: 0, secrets: 0, endings: 0 };
  const warnings = [];

  if (selected.has('premise') && proposal.premise) scenario.premise = appendText(scenario.premise, proposal.premise);
  if (selected.has('worldRules') && proposal.worldRules) scenario.worldRules = appendText(scenario.worldRules, proposal.worldRules);

  for (const item of proposal.characters.filter(c => selected.has(c.pid))) {
    const character = addCharacter(scenario, item.name);
    Object.assign(character, { role: item.role, personality: item.personality, motivation: item.motivation });
    added.characters++;
  }

  for (const item of proposal.episodes.filter(e => selected.has(e.pid))) {
    const episode = addEpisode(scenario, item.title);
    Object.assign(episode, { opening: item.opening, objective: item.objective, nextCondition: item.nextCondition });
    episode.requiredEvents = item.requiredEvents.map(text => ({ id: createId('ev'), text }));
    episode.branches = item.branches.map(b => ({ id: createId('b'), choice: b.choice, outcome: b.outcome }));
    added.episodes++;
  }

  for (const item of proposal.secrets.filter(s => selected.has(s.pid))) {
    const owner = item.owner ? scenario.characters.find(c => c.name === item.owner) : null;
    if (item.owner && !owner) warnings.push("'" + item.text.slice(0, 20) + "' 비밀의 인물 '" + item.owner + "'을 찾지 못해 소유자 없이 추가했어요.");

    const revealEpisode = item.revealEpisode ? scenario.episodes[item.revealEpisode - 1] : null;
    if (item.revealEpisode && !revealEpisode) warnings.push("'" + item.text.slice(0, 20) + "' 비밀의 공개 회차 " + item.revealEpisode + '화가 없어 미정으로 추가했어요.');

    scenario.secrets.push({
      id: createId('s'),
      text: item.text,
      ownerId: owner ? owner.id : null,
      revealEpisodeId: revealEpisode ? revealEpisode.id : null,
      keywords: item.keywords
    });
    added.secrets++;
  }

  for (const item of proposal.endings.filter(e => selected.has(e.pid))) {
    const ending = addEnding(scenario);
    Object.assign(ending, { title: item.title, condition: item.condition });
    added.endings++;
  }

  return { added, warnings };
}

function appendText(current, addition) {
  return current.trim() === '' ? addition : current.trim() + '\n\n' + addition;
}
