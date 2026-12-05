// 테스트 공통 준비: 시연용 가상 작품 '폭설 속의 호텔' (이 프로젝트에서 만든 예시 데이터)

import { createProject } from '../modules/projects.js';
import { addCharacter, addEpisode, addSecret, addEpisodeItem } from '../modules/scenario.js';

export const NOW = 1_700_000_000_000;

export function createHotelProject() {
  const project = createProject('폭설 속의 호텔', NOW);
  const s = project.scenario;
  s.genre = '추리';
  s.premise = '폭설로 고립된 호텔에서 투숙객이 사라진다.';

  const doyun = addCharacter(s, '도윤'); doyun.role = '탐정';
  const harin = addCharacter(s, '하린'); harin.role = '기자';
  const seojun = addCharacter(s, '서준'); seojun.role = '호텔 직원';

  const ep1 = addEpisode(s, '체크인');
  const ep2 = addEpisode(s, '사라진 투숙객');
  const ep3 = addEpisode(s, '모두가 거짓말을 한다');
  const ep4 = addEpisode(s, '지하실의 비밀');

  const ev = addEpisodeItem(s, ep2.id, 'requiredEvents'); ev.text = '투숙객이 사라진다';
  const br = addEpisodeItem(s, ep3.id, 'branches'); br.choice = '하린과 조사'; br.outcome = '기자 수첩 단서';

  const culprit = addSecret(s, seojun.id);
  culprit.text = '서준이 범인이다';
  culprit.revealEpisodeId = ep4.id;
  culprit.keywords = ['범인', '서준이 범인'];

  return { project, s, doyun, harin, seojun, ep1, ep2, ep3, ep4, culprit, ev, br };
}

export function createMemoryStorageArea(initial) {
  const data = Object.assign({}, initial);
  const clone = v => JSON.parse(JSON.stringify(v));
  return {
    data,
    async get(key) {
      if (key === null) return clone(data);
      return key in data ? { [key]: clone(data[key]) } : {};
    },
    async set(items) { for (const k of Object.keys(items)) data[k] = clone(items[k]); },
    async remove(keys) { for (const k of [].concat(keys)) delete data[k]; }
  };
}
