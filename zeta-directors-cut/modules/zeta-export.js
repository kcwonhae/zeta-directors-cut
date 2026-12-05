// =============================================================
// zeta-export.js — 시나리오를 제타 제작 화면에 붙여넣기 좋은 글로 바꾼다.
//
// 제타 제작 화면에 직접 입력하지 않는다. 사용자가 항목별로 복사해 붙여넣는다.
//
// [미확인] 아래 항목 이름(상세 설정, 인트로, 설정집 등)은 이용자 제작 가이드에서 확인한 것이고,
// 실제 제작 화면 구조는 확인하지 않았다. 화면이 다르면 ZETA_FIELD_NAMES만 고치면 된다.
//
// 아이디어의 참고 장면은 넣지 않는다. 작가가 쓴 시나리오만 사용한다.
// =============================================================

import { getEpisodeLabel, formatEpisodeNumber } from './scenario.js';
import { findById } from './common.js';

export const ZETA_FIELD_NAMES = {
  details: '상세 설정',
  character: '캐릭터 프로필',
  intro: '인트로',
  lorebook: '설정집 항목'
};

// 반환: [{ id, label, text }]  — 사이드 패널이 항목마다 [복사] 버튼을 만든다.
export function buildZetaPasteSections(scenario) {
  const sections = [];

  sections.push({ id: 'details', label: ZETA_FIELD_NAMES.details, text: buildDetailsText(scenario) });

  for (const character of scenario.characters) {
    sections.push({
      id: 'character:' + character.id,
      label: ZETA_FIELD_NAMES.character + ': ' + character.name,
      text: buildCharacterText(scenario, character)
    });
  }

  if (scenario.episodes.length > 0 && scenario.episodes[0].opening.trim() !== '') {
    sections.push({ id: 'intro', label: ZETA_FIELD_NAMES.intro, text: scenario.episodes[0].opening.trim() });
  }

  scenario.episodes.forEach((episode, index) => {
    sections.push({
      id: 'episode:' + episode.id,
      label: ZETA_FIELD_NAMES.lorebook + ': ' + formatEpisodeNumber(index) + ' ' + episode.title,
      text: buildEpisodeText(scenario, episode, index)
    });
  });

  return sections.filter(section => section.text.trim() !== '');
}

function buildDetailsText(scenario) {
  const lines = [];
  if (scenario.premise) lines.push(scenario.premise.trim());
  if (scenario.playerRole) lines.push('', '[플레이어] ' + scenario.playerRole.trim());
  if (scenario.worldRules) lines.push('', '[세계관 규칙]', scenario.worldRules.trim());

  const secretLines = scenario.secrets.filter(s => s.text.trim() !== '').map(secret => '- ' + describeSecretRule(scenario, secret));
  if (secretLines.length > 0) lines.push('', '[공개 시점이 정해진 비밀]', ...secretLines);

  if (scenario.endings.length > 0) {
    lines.push('', '[엔딩]', ...scenario.endings.map(e => '- ' + e.title + (e.condition ? ': ' + e.condition : '')));
  }
  return lines.join('\n').trim();
}

// "서준은 범인이다. EP.04 지하실의 비밀 전에는 어떤 인물도 이 사실을 말하거나 암시하지 않는다."
// AI에게 공개 시점을 지키도록 요청하는 문장. 테스트에서 조기 공개가 반복되면 이 문구를 다듬는다.
export function describeSecretRule(scenario, secret) {
  const owner = secret.ownerId ? findById(scenario.characters, secret.ownerId) : null;
  const subject = (owner ? '(' + owner.name + '의 비밀) ' : '') + secret.text.trim();
  if (!secret.revealEpisodeId) return subject + ' 이 사실은 이야기에서 직접 밝히지 않는다.';
  return subject + ' ' + getEpisodeLabel(scenario, secret.revealEpisodeId) + ' 전에는 어떤 인물도 이 사실을 말하거나 암시하지 않는다.';
}

function buildCharacterText(scenario, character) {
  const lines = [character.name + (character.role ? ' (' + character.role + ')' : '')];
  if (character.personality) lines.push('성격: ' + character.personality.trim());
  if (character.motivation) lines.push('행동 동기: ' + character.motivation.trim());
  const secrets = scenario.secrets.filter(s => s.ownerId === character.id && s.text.trim() !== '');
  if (secrets.length > 0) lines.push('숨기고 있는 것: ' + secrets.map(s => describeSecretRule(scenario, s)).join(' '));
  return lines.join('\n');
}

function buildEpisodeText(scenario, episode, index) {
  const lines = [formatEpisodeNumber(index) + ' ' + episode.title];
  if (episode.opening) lines.push('시작: ' + episode.opening.trim());
  if (episode.objective) lines.push('목표: ' + episode.objective.trim());
  const events = episode.requiredEvents.filter(e => e.text.trim() !== '');
  if (events.length > 0) lines.push('반드시 일어나는 일: ' + events.map(e => e.text.trim()).join(', '));
  const branches = episode.branches.filter(b => b.choice.trim() !== '');
  if (branches.length > 0) lines.push('선택에 따라: ' + branches.map(b => b.choice.trim() + ' → ' + b.outcome.trim()).join(' / '));
  if (episode.nextCondition) lines.push('다음 회차 조건: ' + episode.nextCondition.trim());
  return lines.join('\n');
}
