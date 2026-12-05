// =============================================================
// sidepanel.js — 사이드 패널 컨트롤러. 이벤트 → 상태 변경 → 저장 → 렌더링 순서를 관리한다.
//
// 모든 클릭은 같은 길을 지난다.
//   1. 버튼의 data-action으로 CLICK_HANDLERS에서 처리 함수를 찾는다
//   2. 처리 함수가 commitChange(project => 모듈 함수 호출)로 작품을 바꾼다
//   3. commitChange가 저장을 예약하고 render()로 화면을 다시 그린다
//   4. render()는 buildContext()로 비교 결과, 테스트 상태 등을 계산해 각 view에 넘긴다
//
// 글자 입력은 예외다. 입력 중인 칸을 다시 그리면 한글 조합이 끊기므로 상태만 바꾸고,
// 입력칸을 벗어날 때(change) 화면을 다시 그린다. → handleInput, handleChange
//
// 새 버튼을 추가하려면: view에 data-action을 붙이고 CLICK_HANDLERS에 같은 이름의 함수를 추가한다.
// 오류가 나면: 패널에서 우클릭 → 검사 → Console의 [DIRECTOR'S CUT] 메시지를 확인한다.
// =============================================================

import { createProject, addIdea, updateIdea, deleteIdea, serializeProject, parseProjectImport, IMPORT_ERRORS } from '../modules/projects.js';
import {
  setScenarioField, addCharacter, removeCharacter, addSecret, removeSecret, addEpisode, removeEpisode,
  moveEpisode, addEpisodeItem, removeEpisodeItem, addEnding, removeEnding, getEpisodeIndex
} from '../modules/scenario.js';
import { buildCreativeRequest, parseAiResult, applyProposal } from '../modules/ai-bridge.js';
import { saveVersion, restoreVersion, diffScenarios, getLatestVersion, findVersion, getChangedIds, VERSION_ERRORS } from '../modules/versions.js';
import { createTestRun, setCheckResult, findTestRun, buildChecks, SCREENING_ERRORS } from '../modules/screening.js';
import {
  createIssueFromCheck, markIssuesFixed, syncIssuesWithCheck, getRetestTargets, updateIssue, REVISION_ERRORS
} from '../modules/revision.js';
import { buildZetaPasteSections } from '../modules/zeta-export.js';
import { isZetaUrl, getPlotIdFromUrl } from '../modules/zeta-page.js';
import { loadIndex, loadProject, saveProject, deleteProject, loadActiveProjectId, saveActiveProjectId } from '../modules/storage.js';
import { findById } from '../modules/common.js';

import { renderHeader, renderTabs, renderFirstRun } from './views/shell.js';
import { renderStudio } from './views/studio-view.js';
import { renderScreening } from './views/screening-view.js';
import { renderRevision } from './views/revision-view.js';
import { openDialog, confirmDialog, textField } from './views/dialog.js';
import { el, revisionColor } from './views/dom.js';

const SAVE_DELAY_MS = 400;     // 글자 입력을 모았다가 저장하는 시간
const TOAST_DURATION_MS = 3400;

const ERROR_MESSAGES = Object.assign({}, VERSION_ERRORS, SCREENING_ERRORS, REVISION_ERRORS, IMPORT_ERRORS);

const CAPTURE_ERRORS = {
  NOT_ZETA: '지금 보고 있는 탭이 제타가 아니에요. 제타 탭에서 문장을 선택한 뒤 눌러 주세요.',
  NO_CONTENT_SCRIPT: '제타 페이지와 연결되지 않았어요. 제타 탭을 새로고침한 뒤 다시 시도해 주세요.',
  EMPTY_SELECTION: '선택한 글자가 없어요. 제타에서 문장을 드래그해 선택한 뒤 눌러 주세요.'
};

const state = {
  windowId: null,
  zetaTab: { tabId: null, isZeta: false, url: '', plotId: null },
  index: [],
  project: null,
  saveTimer: null,
  pointerDown: false,
  renderPending: false,
  ui: {
    loading: true,
    tab: 'studio',
    studioSection: 'ideas',
    openKeys: new Set(),          // 열려 있는 접이식 영역 (data-open-key)
    highlight: null,              // 다음 렌더링 후 스크롤할 위치 (data-anchor 값)
    firstTitle: '',
    ideaDraft: { title: '', genre: '', note: '' },
    capturedScene: null,
    captureError: null,
    requestFocus: 'outline',
    aiResultText: '',
    aiParse: null,
    aiSelected: new Set(),
    exportIncludeReferences: false,
    testSetup: { versionId: null, episodeId: null, branchId: null },
    activeTestRunId: null,
    issueDrafts: {},
    versionNote: '',
    fixIssueIds: new Set(),
    versionCompare: null,
    compareEpisodeId: null
  }
};

// =============================================================
// 1. 시작, 작품 불러오기, 제타 탭 추적
// =============================================================

async function init() {
  state.windowId = (await chrome.windows.getCurrent()).id;

  document.addEventListener('click', handleClick);
  document.addEventListener('input', handleInput);
  document.addEventListener('change', handleChange);
  document.addEventListener('toggle', handleToggle, true); // toggle은 버블링되지 않아 capture로 받는다
  // 입력칸을 벗어나며 버튼을 누를 때, 다시 그리기 때문에 클릭이 사라지지 않도록 클릭이 끝난 뒤 그린다.
  document.addEventListener('pointerdown', () => { state.pointerDown = true; }, true);
  document.addEventListener('pointerup', () => {
    state.pointerDown = false;
    if (state.renderPending) setTimeout(flushPendingRender, 0);
  }, true);

  chrome.tabs.onActivated.addListener(info => { if (info.windowId === state.windowId) refreshZetaTab(); });
  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => { if (tabId === state.zetaTab.tabId && changeInfo.url) refreshZetaTab(); });

  await refreshZetaTab();
  state.index = await loadIndex();
  const activeId = (await loadActiveProjectId()) || (state.index[0] && state.index[0].id);
  if (activeId) await openProject(activeId);
  state.ui.loading = false;
  render();
}

// 현재 창의 활성 탭이 제타인지 확인한다. 선택 장면 가져오기와 테스트 주소 기록에 쓴다.
async function refreshZetaTab() {
  const [tab] = await chrome.tabs.query({ active: true, windowId: state.windowId });
  const url = (tab && tab.url) || '';
  state.zetaTab = { tabId: tab ? tab.id : null, isZeta: isZetaUrl(url), url, plotId: getPlotIdFromUrl(url) };
  if (!state.ui.loading) render();
}

async function openProject(projectId) {
  await flushPendingSave();
  const project = await loadProject(projectId);
  if (!project) return false;
  state.project = project;
  resetProjectUi();
  await saveActiveProjectId(projectId);
  return true;
}

// 작품을 바꾸면 작품에 딸린 화면 상태를 비운다.
function resetProjectUi() {
  Object.assign(state.ui, {
    aiParse: null, aiSelected: new Set(), aiResultText: '', capturedScene: null, captureError: null,
    testSetup: { versionId: null, episodeId: null, branchId: null }, activeTestRunId: null, issueDrafts: {},
    versionNote: '', fixIssueIds: new Set(), versionCompare: null, compareEpisodeId: null, openKeys: new Set()
  });
}

// =============================================================
// 2. 상태 변경과 저장
// =============================================================

// 작품을 바꾸는 유일한 통로.
// mutate(project)가 { ok: false, error }를 돌려주면 안내만 하고 저장하지 않는다.
// options.debounce: 글자 입력처럼 자주 바뀌면 저장을 잠시 미룬다.
// options.render === false: 화면을 다시 그리지 않는다. (입력 중인 칸 보호)
function commitChange(mutate, options) {
  const opts = options || {};
  if (!state.project) return null;
  const outcome = mutate(state.project);
  if (outcome && outcome.ok === false) {
    showToast(ERROR_MESSAGES[outcome.error] || '처리하지 못했어요.', 'error');
    return null;
  }
  scheduleSave(opts.debounce ? SAVE_DELAY_MS : 0);
  if (opts.render !== false) render();
  return outcome || { ok: true };
}

function scheduleSave(delay) {
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(saveNow, delay);
}

async function saveNow() {
  state.saveTimer = null;
  if (!state.project) return;
  try {
    await saveProject(state.project);
    state.index = await loadIndex();
  } catch (error) {
    console.error("[DIRECTOR'S CUT] 저장 실패", error);
    showToast('저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.', 'error');
  }
}

async function flushPendingSave() {
  if (state.saveTimer === null) return;
  clearTimeout(state.saveTimer);
  await saveNow();
}

// =============================================================
// 3. 렌더링
// =============================================================

function buildContext() {
  const project = state.project;
  const ui = state.ui;
  const latestVersion = getLatestVersion(project);
  const changes = latestVersion ? diffScenarios(latestVersion.scenario, project.scenario) : [];

  // 새 테스트 설정: 고른 버전/에피소드가 없거나 사라졌으면 최신 버전의 첫 에피소드로 맞춘다.
  const setupVersion = findVersion(project, ui.testSetup.versionId) || latestVersion;
  if (setupVersion) {
    ui.testSetup.versionId = setupVersion.id;
    if (!findById(setupVersion.scenario.episodes, ui.testSetup.episodeId)) {
      ui.testSetup.episodeId = setupVersion.scenario.episodes.length ? setupVersion.scenario.episodes[0].id : null;
      ui.testSetup.branchId = null;
    }
  }
  let preview = null;
  if (setupVersion && ui.testSetup.episodeId) {
    const checks = buildChecks(setupVersion.scenario, ui.testSetup.episodeId, ui.testSetup.branchId);
    preview = {
      total: checks.length,
      events: checks.filter(c => c.kind === 'event').length,
      secrets: checks.filter(c => c.kind === 'secret').length,
      branch: checks.some(c => c.kind === 'branch'),
      retest: getRetestTargets(project, { versionId: setupVersion.id, episodeId: ui.testSetup.episodeId }).length
    };
  }

  const activeRun = findTestRun(project, ui.activeTestRunId) || project.testRuns[project.testRuns.length - 1] || null;

  return {
    project,
    scenario: project.scenario,
    index: state.index,
    ui,
    zetaTab: state.zetaTab,
    latestVersion,
    changes,
    changedIds: getChangedIds(changes),
    openIssueCount: project.issues.filter(issue => issue.status === 'open').length,
    aiRequestText: ui.tab === 'studio' && ui.studioSection === 'writing' ? buildCreativeRequest(project, ui.requestFocus) : '',
    setup: { version: setupVersion, preview },
    activeRun,
    runVersion: activeRun ? findVersion(project, activeRun.versionId) : null,
    retestTargets: activeRun ? getRetestTargets(project, activeRun) : [],
    versionCompareResult: buildVersionCompare(project, ui.versionCompare)
  };
}

function buildVersionCompare(project, request) {
  if (!request) return null;
  const version = findVersion(project, request.versionId);
  if (!version) return null;
  if (request.against === 'working') {
    return { title: 'v' + version.number + ' → 지금 작업본', changes: diffScenarios(version.scenario, project.scenario) };
  }
  const index = project.versions.indexOf(version);
  const previous = project.versions[index - 1];
  if (!previous) return null;
  return { title: 'v' + previous.number + ' → v' + version.number, changes: diffScenarios(previous.scenario, version.scenario) };
}

// 화면 전체를 다시 그린다. 포커스와 스크롤 위치는 유지하고, 바로가기 대상이 있으면 그리로 스크롤한다.
function render() {
  const header = document.getElementById('dc-header');
  const tabs = document.getElementById('dc-tabs');
  const main = document.getElementById('dc-main');
  state.renderPending = false;

  if (state.ui.loading) return;
  if (!state.project) {
    header.replaceChildren();
    tabs.hidden = true;
    main.replaceChildren(renderFirstRun());
    return;
  }

  const active = document.activeElement;
  const focusKey = active && active.dataset ? active.dataset.focusKey : null;
  const scrollTop = main.scrollTop;

  const ctx = buildContext();
  document.querySelector('.dc-app').style.setProperty('--rev-next', revisionColor(ctx.latestVersion ? ctx.latestVersion.number + 1 : 1).hex);
  header.replaceChildren(...renderHeader(ctx));
  tabs.hidden = false;
  tabs.replaceChildren(...renderTabs(ctx));
  main.replaceChildren(renderMain(ctx));
  main.scrollTop = scrollTop;

  if (focusKey) {
    const target = document.querySelector('[data-focus-key="' + CSS.escape(focusKey) + '"]');
    if (target) target.focus({ preventScroll: true });
  }
  if (state.ui.highlight) {
    const target = document.querySelector('[data-anchor="' + CSS.escape(state.ui.highlight) + '"]');
    state.ui.highlight = null;
    if (target) {
      target.scrollIntoView({ block: 'center' });
      target.classList.add('is-target');
    }
  }
}

function renderMain(ctx) {
  if (ctx.ui.tab === 'screening') return renderScreening(ctx);
  if (ctx.ui.tab === 'revision') return renderRevision(ctx);
  return renderStudio(ctx);
}

// 누르고 있는 중이면 손을 뗀 뒤에 그린다. (그리는 사이 버튼이 바뀌어 클릭이 사라지는 것을 막음)
function requestRender() {
  if (state.pointerDown) state.renderPending = true;
  else render();
}

function flushPendingRender() {
  if (state.renderPending) render();
}

let toastTimer = null;
function showToast(message, type) {
  const toast = document.getElementById('dc-toast');
  toast.textContent = message;
  toast.className = 'dc-toast is-visible' + (type === 'error' ? ' is-error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.className = 'dc-toast'; }, TOAST_DURATION_MS);
}

// =============================================================
// 4. 이벤트 연결
// =============================================================

function handleClick(event) {
  const target = event.target.closest('[data-action]');
  if (!target || target.disabled) return;
  const handler = CLICK_HANDLERS[target.dataset.action];
  if (handler) handler(target.dataset, target);
}

function handleToggle(event) {
  const key = event.target.dataset ? event.target.dataset.openKey : null;
  if (!key) return;
  if (event.target.open) state.ui.openKeys.add(key);
  else state.ui.openKeys.delete(key);
}

// 글자 입력: 상태만 바꾸고 다시 그리지 않는다.
function handleInput(event) {
  const target = event.target;
  if (!target.dataset) return;

  // 각본 입력칸 (data-path="episodes/ep_1/title")
  if (target.dataset.path) {
    commitChange(project => { setScenarioField(project.scenario, target.dataset.path.split('/'), target.value); }, { debounce: true, render: false });
    return;
  }
  const handler = INPUT_HANDLERS[target.dataset.field];
  if (handler) handler(target);
}

// 입력칸을 벗어났거나, 선택 상자·체크박스를 바꿨을 때
function handleChange(event) {
  const target = event.target;
  if (!target.dataset) return;
  if (target.dataset.path) { requestRender(); return; }
  const handler = CHANGE_HANDLERS[target.dataset.field];
  if (handler) handler(target);
}

const INPUT_HANDLERS = {
  'first-title': input => { state.ui.firstTitle = input.value; },
  'idea-title': input => { state.ui.ideaDraft.title = input.value; },
  'idea-genre': input => { state.ui.ideaDraft.genre = input.value; },
  'idea-note': input => { state.ui.ideaDraft.note = input.value; },
  'ai-result': input => { state.ui.aiResultText = input.value; },
  'version-note': input => { state.ui.versionNote = input.value; },
  'brief': input => commitChange(project => { project.brief[input.dataset.id] = input.value; }, { debounce: true, render: false }),
  'issue-actual': input => { draftFor(input.dataset.id).actual = input.value; },
  'issue-edit': input => commitChange(project => updateIssue(project, input.dataset.id, { [input.dataset.value]: input.value }), { debounce: true, render: false }),
  'run-excerpt': input => commitChange(project => {
    const run = findTestRun(project, input.dataset.id);
    if (run) run.excerpt = input.value;
  }, { debounce: true, render: false })
};

const CHANGE_HANDLERS = {
  'project-select': select => switchProject(select.value),
  'proposal-pick': box => {
    if (box.checked) state.ui.aiSelected.add(box.dataset.id);
    else state.ui.aiSelected.delete(box.dataset.id);
    requestRender();
  },
  'export-include-references': box => { state.ui.exportIncludeReferences = box.checked; },
  'import-file': input => importProjectFile(input),
  'test-version': select => { state.ui.testSetup.versionId = select.value; state.ui.testSetup.episodeId = null; render(); },
  'test-episode': select => { state.ui.testSetup.episodeId = select.value; state.ui.testSetup.branchId = null; render(); },
  'test-branch': select => { state.ui.testSetup.branchId = select.value || null; render(); },
  'issue-type': select => { draftFor(select.dataset.id).type = select.value; },
  'run-excerpt': () => requestRender(),
  'fix-issue': box => {
    if (box.checked) state.ui.fixIssueIds.add(box.dataset.id);
    else state.ui.fixIssueIds.delete(box.dataset.id);
  },
  'compare-episode': select => { state.ui.compareEpisodeId = select.value; render(); }
};

function draftFor(checkId) {
  if (!state.ui.issueDrafts[checkId]) state.ui.issueDrafts[checkId] = {};
  return state.ui.issueDrafts[checkId];
}

// data-action 이름 → 처리 함수. data는 버튼의 data-* 값 (data.id, data.value 등)
const CLICK_HANDLERS = {
  // ----- 탭과 작품 -----
  'switch-tab'(data) { state.ui.tab = data.value; render(); document.getElementById('dc-main').scrollTop = 0; },
  'studio-section'(data) { state.ui.studioSection = data.value; render(); document.getElementById('dc-main').scrollTop = 0; },
  'create-first-project'() { createAndOpenProject(state.ui.firstTitle); },
  'new-project'() { askNewProject(); },
  // demo/demo.html을 새 탭으로 연다. (tabs 권한 없이 가능)
  'open-demo'() { chrome.tabs.create({ url: chrome.runtime.getURL('demo/demo.html') }); },

  // ----- 아이디어 -----
  'capture-scene'() { captureSelection(scene => { state.ui.capturedScene = scene; }); },
  'clear-captured-scene'() { state.ui.capturedScene = null; render(); },
  'save-idea'() { saveIdeaToCurrentProject(); },
  'idea-to-new-project'() { startNewProjectFromIdea(); },
  'edit-idea'(data) { openIdeaDialog(data.id); },
  'delete-idea'(data) { confirmThen('아이디어를 삭제할까요?', '되돌릴 수 없어요.', '삭제', () => commitChange(p => { deleteIdea(p, data.id); })); },

  // ----- AI와 쓰기 -----
  'pick-request-focus'(data) { state.ui.requestFocus = data.value; render(); },
  'copy-ai-request'() { copyText(buildCreativeRequest(state.project, state.ui.requestFocus), '요청문을 복사했어요. AI에 붙여넣으세요.'); },
  'parse-ai-result'() {
    state.ui.aiParse = parseAiResult(state.ui.aiResultText);
    state.ui.aiSelected = new Set();
    render();
  },
  'select-all-proposal'() {
    const p = state.ui.aiParse && state.ui.aiParse.proposal;
    if (!p) return;
    const ids = [].concat(p.characters, p.secrets, p.episodes, p.endings).map(item => item.pid);
    if (p.premise) ids.push('premise');
    if (p.worldRules) ids.push('worldRules');
    state.ui.aiSelected = new Set(ids);
    render();
  },
  'clear-proposal'() { state.ui.aiSelected = new Set(); render(); },
  'apply-proposal'() { applySelectedProposal(); },

  // ----- 각본 -----
  'add-character'() { commitChange(p => { state.ui.openKeys.add('char:' + addCharacter(p.scenario).id); }); },
  'remove-character'(data) { confirmThen('인물을 삭제할까요?', '이 인물의 비밀은 "소유자 없음"으로 남아요.', '삭제', () => commitChange(p => { removeCharacter(p.scenario, data.id); })); },
  'add-secret'(data) { commitChange(p => { addSecret(p.scenario, data.id || null); }); },
  'remove-secret'(data) { confirmThen('비밀을 삭제할까요?', '이 비밀로 만들어지던 테스트 항목도 다음 버전부터 사라져요.', '삭제', () => commitChange(p => { removeSecret(p.scenario, data.id); })); },
  'add-episode'() { commitChange(p => { state.ui.openKeys.add('ep:' + addEpisode(p.scenario).id); }); },
  'remove-episode'(data) { confirmThen('에피소드를 삭제할까요?', '이 회차에 공개되던 비밀은 "미정"이 돼요.', '삭제', () => commitChange(p => { removeEpisode(p.scenario, data.id); })); },
  'move-episode'(data) { commitChange(p => { moveEpisode(p.scenario, data.id, Number(data.value)); }); },
  'add-episode-item'(data) { commitChange(p => { addEpisodeItem(p.scenario, data.id, data.value); }); },
  'remove-episode-item'(data) {
    const [listName, itemId] = data.value.split(':');
    commitChange(p => { removeEpisodeItem(p.scenario, data.id, listName, itemId); });
  },
  'add-ending'() { commitChange(p => { addEnding(p.scenario); }); },
  'remove-ending'(data) { commitChange(p => { removeEnding(p.scenario, data.id); }); },
  'jump-to'(data) { jumpToSetting(data.value, data.id, data.episode); },

  // ----- 내보내기 -----
  'copy-paste-section'(data) {
    const section = buildZetaPasteSections(state.project.scenario).find(item => item.id === data.id);
    if (section) copyText(section.text, "'" + section.label + "'을 복사했어요.");
  },
  'export-project'() { exportProject(); },
  'import-project'() { document.getElementById('dc-import-file').click(); },
  'delete-project'() { deleteCurrentProject(); },

  // ----- SCREENING -----
  'start-test'() { startTest(); },
  'open-run'(data) { state.ui.activeTestRunId = data.id; render(); document.getElementById('dc-main').scrollTop = 0; },
  'judge-check'(data) { judgeCheck(data.id, data.value); },
  'register-issue'(data) { registerIssue(data.id); },
  'go-issue'(data) { state.ui.tab = 'revision'; state.ui.highlight = 'issue:' + data.id; render(); },
  'capture-excerpt'() {
    captureSelection(scene => {
      const run = findTestRun(state.project, state.ui.activeTestRunId) || state.project.testRuns[state.project.testRuns.length - 1];
      if (run) commitChange(() => { run.excerpt = scene.text; }, { render: false });
    });
  },

  // ----- REVISION -----
  'save-version'() { saveNewVersion(); },
  'compare-version'(data) {
    const same = state.ui.versionCompare && state.ui.versionCompare.versionId === data.id && state.ui.versionCompare.against === data.value;
    state.ui.versionCompare = same ? null : { versionId: data.id, against: data.value };
    render();
  },
  'close-compare'() { state.ui.versionCompare = null; render(); },
  'restore-version'(data) { restoreToVersion(data.id); }
};

// =============================================================
// 5. 기능별 처리
// =============================================================

// ----- 작품 -----

async function createAndOpenProject(title, setup) {
  await flushPendingSave();
  const project = createProject((title || '').trim(), Date.now());
  if (setup) setup(project);
  await saveProject(project);
  state.index = await loadIndex();
  await openProject(project.id);
  state.ui.tab = 'studio';
  render();
  return project;
}

async function askNewProject() {
  const result = await openDialog({
    title: '새 작품',
    body: textField('작품 이름', 'title', '', { required: true, maxLength: 40, placeholder: '예: 폭설 속의 호텔' }),
    actions: [{ label: '취소', value: 'cancel', skipValidation: true }, { label: '만들기', value: 'ok', style: 'primary' }]
  });
  if (result.action === 'ok') {
    await createAndOpenProject(result.fields.title);
    showToast('새 작품을 만들었어요.');
  }
}

async function switchProject(projectId) {
  if (!projectId || (state.project && state.project.id === projectId)) return;
  if (await openProject(projectId)) render();
}

async function deleteCurrentProject() {
  const title = state.project.scenario.title;
  const ok = await confirmDialog("'" + title + "'을 삭제할까요?", '시나리오, 버전, 테스트, 문제 기록이 모두 지워지고 되돌릴 수 없어요. 먼저 JSON으로 내보내 두면 다시 가져올 수 있어요.', '삭제', 'danger');
  if (!ok) return;
  clearTimeout(state.saveTimer);
  state.saveTimer = null;
  await deleteProject(state.project.id);
  state.index = await loadIndex();
  state.project = null;
  if (state.index.length > 0) await openProject(state.index[0].id);
  render();
  showToast('작품을 삭제했어요.');
}

function exportProject() {
  const json = serializeProject(state.project, { includeReferences: state.ui.exportIncludeReferences }, Date.now());
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = el('a', { href: url, download: safeFileName(state.project.scenario.title) + '.json' });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('JSON 파일로 내보냈어요.');
}

function safeFileName(title) {
  return (title || 'directors-cut').replace(/[^0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ _.-]/g, '').trim() || 'directors-cut';
}

async function importProjectFile(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  const result = parseProjectImport(await file.text(), Date.now());
  if (!result.ok) { showToast(IMPORT_ERRORS[result.error], 'error'); return; }
  await saveProject(result.project);
  state.index = await loadIndex();
  await openProject(result.project.id);
  render();
  showToast("'" + result.project.scenario.title + "'을 가져왔어요. 기존 작품은 그대로예요.");
}

// ----- 아이디어 -----

// 제타 탭에서 사용자가 선택한 글자를 받아 onScene(scene)에 넘긴다.
async function captureSelection(onScene) {
  state.ui.captureError = null;
  const response = await askZetaTab({ type: 'DC_GET_SELECTION' });
  if (!response.ok) {
    state.ui.captureError = CAPTURE_ERRORS[response.error] || CAPTURE_ERRORS.NO_CONTENT_SCRIPT;
  } else if (!response.text) {
    state.ui.captureError = CAPTURE_ERRORS.EMPTY_SELECTION;
  } else {
    onScene({ text: response.text, truncated: response.truncated, pageTitle: response.pageTitle, url: response.url, capturedAt: Date.now() });
  }
  render();
}

// 활성 제타 탭의 content.js에 메시지를 보낸다.
async function askZetaTab(message) {
  if (!state.zetaTab.isZeta || state.zetaTab.tabId === null) return { ok: false, error: 'NOT_ZETA' };
  try {
    const response = await chrome.tabs.sendMessage(state.zetaTab.tabId, message);
    return response || { ok: false, error: 'NO_CONTENT_SCRIPT' };
  } catch (error) {
    return { ok: false, error: 'NO_CONTENT_SCRIPT' };
  }
}

function saveIdeaToCurrentProject() {
  const draft = state.ui.ideaDraft;
  if (!draft.note.trim() && !state.ui.capturedScene) { showToast('아이디어를 적거나 장면을 가져와 주세요.', 'error'); return; }
  commitChange(project => { addIdea(project, Object.assign({}, draft, { reference: state.ui.capturedScene }), Date.now()); }, { render: false });
  state.ui.ideaDraft = { title: '', genre: '', note: '' };
  state.ui.capturedScene = null;
  render();
  showToast('아이디어를 저장했어요.');
}

async function startNewProjectFromIdea() {
  const draft = Object.assign({}, state.ui.ideaDraft);
  const reference = state.ui.capturedScene;
  if (!draft.note.trim() && !draft.title.trim()) { showToast('제목이나 아이디어를 먼저 적어 주세요.', 'error'); return; }
  await createAndOpenProject(draft.title || '새 작품', project => {
    project.scenario.genre = draft.genre;
    addIdea(project, Object.assign({}, draft, { reference }), Date.now());
  });
  state.ui.ideaDraft = { title: '', genre: '', note: '' };
  showToast('아이디어로 새 작품을 시작했어요.');
}

async function openIdeaDialog(ideaId) {
  const idea = findById(state.project.ideas, ideaId);
  if (!idea) return;
  const result = await openDialog({
    title: '아이디어 수정',
    body: [
      textField('제목', 'title', idea.title, { required: true, maxLength: 60 }),
      textField('장르', 'genre', idea.genre, { maxLength: 20 }),
      textField('내 아이디어', 'note', idea.note, { multiline: true }),
      idea.reference ? el('label', { class: 'dc-check' }, [el('input', { type: 'checkbox', name: 'removeReference', value: 'yes' }), el('span', { text: '참고 장면 빼기' })]) : null
    ],
    actions: [{ label: '취소', value: 'cancel', skipValidation: true }, { label: '저장', value: 'save', style: 'primary' }]
  });
  if (result.action !== 'save') return;
  commitChange(project => {
    updateIdea(project, ideaId, {
      title: result.fields.title, genre: result.fields.genre, note: result.fields.note,
      removeReference: (result.fields.removeReference || []).length > 0
    });
  });
}

// ----- AI와 쓰기 -----

function applySelectedProposal() {
  const parse = state.ui.aiParse;
  if (!parse || !parse.ok) return;
  let summary = null;
  commitChange(project => { summary = applyProposal(project.scenario, parse.proposal, [...state.ui.aiSelected]); }, { render: false });
  const a = summary.added;
  state.ui.aiParse = null;
  state.ui.aiSelected = new Set();
  state.ui.aiResultText = '';
  state.ui.studioSection = 'screenplay';
  render();
  document.getElementById('dc-main').scrollTop = 0;
  const parts = [a.characters && '인물 ' + a.characters, a.episodes && '에피소드 ' + a.episodes, a.secrets && '비밀 ' + a.secrets, a.endings && '엔딩 ' + a.endings].filter(Boolean);
  showToast((parts.length ? parts.join(', ') + '개를 각본에 추가했어요.' : '작품 소개를 반영했어요.') + (summary.warnings.length ? ' 확인할 점: ' + summary.warnings[0] : ' 다듬은 뒤 버전으로 저장하세요.'));
}

// ----- 각본 바로가기 -----

// REVISION의 "수정할 위치"나 각본 안의 비밀 링크에서 호출된다.
// 해당 설정이 들어 있는 접이식 영역을 열고, 렌더링 후 그 위치로 스크롤한다.
function jumpToSetting(kind, id, episodeId) {
  const scenario = state.project.scenario;
  let anchor = null;

  if (kind === 'secret') {
    const secret = findById(scenario.secrets, id);
    if (secret) {
      if (secret.ownerId) state.ui.openKeys.add('char:' + secret.ownerId);
      anchor = 'secret:' + id;
    }
  } else if (kind === 'episode') {
    if (getEpisodeIndex(scenario, id) !== -1) { state.ui.openKeys.add('ep:' + id); anchor = 'episode:' + id; }
  } else if (kind === 'event' || kind === 'branch') {
    if (getEpisodeIndex(scenario, episodeId) !== -1) { state.ui.openKeys.add('ep:' + episodeId); anchor = kind + ':' + id; }
  } else if (kind === 'characters') {
    anchor = 'characters';
  } else if (kind === 'basics') {
    anchor = 'basics:' + id;
  }

  if (!anchor) { showToast('작업본에서 이 설정을 찾을 수 없어요. 삭제되었을 수 있어요.', 'error'); return; }
  state.ui.tab = 'studio';
  state.ui.studioSection = 'screenplay';
  state.ui.highlight = anchor;
  render();
}

// ----- SCREENING -----

function startTest() {
  const setup = state.ui.testSetup;
  const playUrl = state.zetaTab.isZeta ? state.zetaTab.url : '';
  const outcome = commitChange(project => createTestRun(project, setup.versionId, setup.episodeId, setup.branchId, Date.now(), playUrl), { render: false });
  if (!outcome) return;
  state.ui.activeTestRunId = outcome.testRun.id;
  state.ui.openKeys.delete('screening-setup'); // 시작하면 설정 영역을 접는다
  render();
  showToast('테스트를 시작했어요. 제타에서 플레이한 뒤 항목을 판정해 주세요.');
}

// 판정 버튼. 같은 버튼을 다시 누르면 미확인으로 되돌린다.
function judgeCheck(checkId, result) {
  const run = findTestRun(state.project, state.ui.activeTestRunId) || state.project.testRuns[state.project.testRuns.length - 1];
  if (!run) return;
  const check = findById(run.checks, checkId);
  if (!check) return;
  const next = check.result === result ? 'unchecked' : result;

  let sync = { verified: [], reopened: [] };
  commitChange(project => {
    setCheckResult(run, checkId, next);
    sync = syncIssuesWithCheck(project, run, check, Date.now());
  });
  if (sync.verified.length) showToast('재검증 통과: 문제 ' + sync.verified.length + '개가 해결 확인으로 바뀌었어요.');
  if (sync.reopened.length) showToast('같은 문제가 다시 나타났어요. 원래 문제를 다시 열었어요.', 'error');
}

function registerIssue(checkId) {
  const run = findTestRun(state.project, state.ui.activeTestRunId) || state.project.testRuns[state.project.testRuns.length - 1];
  if (!run) return;
  const draft = state.ui.issueDrafts[checkId] || {};
  const outcome = commitChange(project => createIssueFromCheck(project, run.id, checkId, { actual: draft.actual || '', type: draft.type }, Date.now()));
  if (outcome && outcome.created) {
    delete state.ui.issueDrafts[checkId];
    showToast('문제를 등록했어요. REVISION에서 관련 설정으로 바로 이동할 수 있어요.');
  }
}

// ----- REVISION -----

function saveNewVersion() {
  const fixIds = [...state.ui.fixIssueIds];
  const outcome = commitChange(project => {
    const result = saveVersion(project, state.ui.versionNote, Date.now());
    if (result.ok && fixIds.length) markIssuesFixed(project, fixIds, result.version.id, Date.now());
    return result;
  }, { render: false });
  if (!outcome) return;
  state.ui.versionNote = '';
  state.ui.fixIssueIds = new Set();
  state.ui.testSetup.versionId = outcome.version.id;
  state.ui.testSetup.episodeId = null;
  render();
  showToast('v' + outcome.version.number + '을 저장했어요.' + (fixIds.length ? ' 재검증할 문제 ' + fixIds.length + '개는 SCREENING에서 v' + outcome.version.number + '으로 테스트하세요.' : ''));
}

async function restoreToVersion(versionId) {
  const version = findVersion(state.project, versionId);
  if (!version) return;
  const latest = getLatestVersion(state.project);
  const unsaved = latest ? diffScenarios(latest.scenario, state.project.scenario).length : 0;
  const ok = await confirmDialog(
    'v' + version.number + '으로 복원할까요?',
    '작업본이 v' + version.number + '의 내용으로 바뀌어요. 버전, 테스트, 문제 기록은 그대로 남아요.'
      + (unsaved ? ' 저장하지 않은 수정 ' + unsaved + '곳은 사라져요.' : ''),
    '복원'
  );
  if (!ok) return;
  commitChange(project => restoreVersion(project, versionId));
  showToast('v' + version.number + '의 내용으로 작업본을 되돌렸어요. 저장하면 새 버전 번호가 붙어요.');
}

// ----- 공통 -----

async function copyText(text, message) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(message);
  } catch (error) {
    showToast('복사하지 못했어요. 글을 직접 선택해 복사해 주세요.', 'error');
  }
}

async function confirmThen(title, description, label, action) {
  if (await confirmDialog(title, description, label, 'danger')) action();
}

init().catch(error => {
  console.error("[DIRECTOR'S CUT] 시작 실패", error);
  document.getElementById('dc-main').replaceChildren(el('p', { class: 'dc-error', text: '패널을 시작하지 못했어요. 패널을 닫았다가 다시 열어 주세요.' }));
});
