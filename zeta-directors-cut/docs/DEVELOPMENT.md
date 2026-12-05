# 개발 문서: 주요 함수, 데이터 흐름, 수정 위치

여기 나오는 함수는 모두 실제 코드에 있습니다.

## 1. 데이터 구조

```js
project {
  id, createdAt, updatedAt,
  scenario: {                      // 작업본. 각본 탭에서 고치는 대상
    title, genre, premise, playerRole, worldRules,
    characters: [{ id, name, role, personality, motivation }],
    secrets:    [{ id, text, ownerId, revealEpisodeId, keywords }],
    episodes:   [{ id, title, opening, objective,
                   requiredEvents: [{ id, text }],          // 작가가 지키는 뼈대
                   branches: [{ id, choice, outcome }],     // 플레이어가 고르는 부분
                   nextCondition }],
    endings:    [{ id, title, condition }]
  },
  brief:    { mood, conflict, endingStyle },  // AI 요청 방향. 버전에 넣지 않음
  ideas:    [{ id, title, genre, note, reference: { text, pageTitle, url, capturedAt } | null }],
  versions: [{ id, number, note, createdAt, scenario }],   // scenario의 복사본. 저장 후 변경 없음
  testRuns: [{ id, versionId, episodeId, focusBranchId, playUrl, createdAt, excerpt,
               checks: [{ id, kind, refId, label, result, note }] }],
  issues:   [{ id, testRunId, checkId, checkKind, checkRefId, versionId, episodeId,
               type, expected, actual, related: [{ kind, id, episodeId? }],
               fixNote, status, fixedInVersionId, verifiedByTestRunId, history: [...] }]
}
```

| 상태 | 위치 |
|---|---|
| 작성 중인 시나리오 | `project.scenario` |
| 확정한 시나리오 | `project.versions[].scenario` |
| 테스트한 버전 | `testRun.versionId` |
| 항목 판정 | `check.result`: `unchecked` / `pass` / `issue` |
| 테스트 상태 | `screening.getTestRunStatus()`가 계산: 미확인 / 통과 / 문제 발견 / 수정 후 재검증 필요 |
| 문제 상태 | `issue.status`: `open` / `needs-retest` / `verified` |

저장 키: `dc:index`(작품 목록), `dc:project:<id>`(작품 하나), `dc:active`(마지막 작품). → `modules/storage.js`

**ID가 핵심입니다.** 버전은 시나리오를 통째로 복사하므로 인물·비밀·사건의 ID가 버전 사이에서 같습니다. 그래서 v1 테스트의 "비밀 s_1 공개 여부" 항목과 v2 테스트의 같은 항목을 `refId`로 이을 수 있습니다.

## 2. 클릭 하나가 처리되는 순서

```
<button data-action="judge-check" data-id="ck_1" data-value="pass">   (screening-view.js)
  │ 클릭
  ▼
handleClick → CLICK_HANDLERS['judge-check'] → judgeCheck(checkId, 'pass')        (sidepanel.js)
  │
  ▼
commitChange(project => {
    setCheckResult(run, checkId, 'pass')                    screening.js: 판정 기록
    syncIssuesWithCheck(project, run, check, now)           revision.js: 재검증 대상이면 해결 확인
})
  ├ scheduleSave(0) → saveNow() → storage.saveProject()     저장 + 작품 목록 갱신
  └ render() → buildContext() → renderScreening(ctx)        다시 그리기
```

글자 입력(`input` 이벤트)은 다시 그리지 않고 상태만 바꿉니다. 입력칸을 벗어날 때(`change`) 다시 그립니다. 입력 중에 칸을 다시 만들면 한글 조합이 끊기기 때문입니다.
버튼을 누르는 도중에 다시 그리면 클릭이 사라질 수 있어서, 마우스를 뗀 뒤 그립니다. (`requestRender`, `flushPendingRender`)

## 3. 각본 입력칸이 저장되는 방식

입력칸에 `data-path="episodes/ep_1/requiredEvents/ev_2/text"`를 붙이면 끝입니다.

```
handleInput → setScenarioField(project.scenario, ['episodes','ep_1','requiredEvents','ev_2','text'], 값)
```

`setScenarioField()`(scenario.js)는 배열을 ID로 찾아 내려가며 값을 바꿉니다. `keywords`는 쉼표로 나눠 배열로 저장하고, `ownerId`·`revealEpisodeId`는 빈 값이면 `null`이 됩니다.

## 4. 기능별 흐름

### 아이디어와 장면 가져오기
```
[선택한 장면 가져오기] → captureSelection() → askZetaTab({ type: 'DC_GET_SELECTION' })
  → chrome.tabs.sendMessage → content.js → ZetaAdapter.getSelectedScene()   (window.getSelection)
  → ui.capturedScene → [이 작품에 저장] → projects.addIdea(project, { ..., reference })
```
실패하면 `CAPTURE_ERRORS`의 안내가 나옵니다: 제타 탭이 아님 / 연결 안 됨(새로고침 필요) / 선택 없음.

### AI와 쓰기
```
buildCreativeRequest(project, focusId)   요청문 (내 메모 O, 참고 장면 X)
parseAiResult(text)                      JSON 추출 → 검증 → { proposal, warnings } 또는 { error }
applyProposal(scenario, proposal, ids)   인물 → 에피소드 → 비밀(이름·회차 번호를 ID로) → 엔딩 순서로 추가
```

### 테스트
```
createTestRun(project, versionId, episodeId, branchId, now, playUrl)
  └ buildChecks(version.scenario, ...)   필수 사건 + getRestrictedSecrets() + 분기 + STANDARD_CHECKS
setCheckResult(run, checkId, result)
findKeywordCandidates(scenario, episodeId, excerpt)
```

### 문제와 재검증
```
createIssueFromCheck(project, runId, checkId, { actual, type })
  └ findRelatedSettings(scenario, check.kind, check.refId, episodeId)   수정할 위치 목록
saveVersion(project, note, now) → markIssuesFixed(project, ids, versionId)   → needs-retest
새 버전 테스트에서 판정 → syncIssuesWithCheck()
  └ getRetestTargets(project, run)      같은 에피소드 + 수정 버전 이후 테스트인 문제
     통과 → verified / 문제 → open (재발)
compareResultsByVersion(project, episodeId)   버전별 결과 표
```

### 바로가기
REVISION의 수정할 위치 → `jumpToSetting(kind, id, episodeId)`가 접힌 영역을 열고(`ui.openKeys`) `ui.highlight`를 정합니다. `render()`가 끝나면 `[data-anchor="secret:s_1"]`로 스크롤합니다.

## 5. 수정하고 싶을 때 볼 곳

| 하고 싶은 것 | 파일 | 함수/위치 |
|---|---|---|
| 비밀 공개 규칙 바꾸기 | `modules/scenario.js` | `getRestrictedSecrets()` |
| 테스트 공통 항목 바꾸기 | `modules/screening.js` | `STANDARD_CHECKS` |
| 자동 테스트 항목 규칙 | `modules/screening.js` | `buildChecks()` |
| 새 문제 유형 추가 | `modules/revision.js` | `ISSUE_TYPES`, `TYPE_BY_CHECK_KIND` |
| 문제와 설정 연결 규칙 | `modules/revision.js` | `findRelatedSettings()`, `describeRelated()` |
| 재검증 조건 | `modules/revision.js` | `getRetestTargets()`, `syncIssuesWithCheck()` |
| 버전 비교 항목 | `modules/versions.js` | `FIELD_LABELS`, `diffScenarios()` |
| AI 요청 종류·결과 형식 | `modules/ai-bridge.js` | `REQUEST_FOCUSES`, `RESULT_FORMAT_EXAMPLE`, `parseAiResult()` |
| 제타 제작 화면 항목 이름 | `modules/zeta-export.js` | `ZETA_FIELD_NAMES`, `describeSecretRule()` |
| 제타 주소 규칙 | `modules/zeta-page.js`, `manifest.json` | `ZETA_HOSTS`, `getPlotIdFromUrl()` |
| 장면 가져오기 방식 | `content/zeta-adapter.js` | `getSelectedScene()`, `MAX_SCENE_LENGTH` |
| 각본에 새 입력칸 | `sidepanel/views/screenplay-view.js` | `data-path`만 붙이면 저장됨. 데이터 필드면 `projects.js`의 `createEmptyScenario()`, `normalizeScenario()`도 |
| 새 저장 필드 | `modules/projects.js` | `createProject()`, `normalizeProject()` |
| 버전 색 | `sidepanel/views/dom.js` | `REVISION_COLORS` |
| 탭 추가 | `sidepanel/views/shell.js`, `sidepanel.js` | `TABS`, `renderMain()` |
| 새 버튼 | view 파일, `sidepanel.js` | `data-action` ↔ `CLICK_HANDLERS` |
| 오류 문구 | 각 모듈의 `*_ERRORS`, `sidepanel.js`의 `CAPTURE_ERRORS` | |

## 6. 문제가 생겼을 때

| 증상 | 먼저 볼 곳 |
|---|---|
| "제타 탭이 아니에요" | `zeta-page.js`의 `ZETA_HOSTS`, manifest `host_permissions` |
| "제타 페이지와 연결되지 않았어요" | 제타 탭 새로고침 (설치 전에 열린 탭), manifest `content_scripts.matches` |
| 장면이 비어서 옴 | 제타가 글자 선택을 막는지 확인 (ZETA_CHECKLIST 1단계), `getSelectedScene()` |
| 테스트 항목에 비밀이 안 나옴 | 그 비밀의 공개 회차, 내용이 비었는지, `getRestrictedSecrets()` |
| 재검증이 해결로 안 바뀜 | 테스트 버전이 수정 버전 이후인지, 같은 에피소드인지, `getRetestTargets()` |
| 저장 안 됨 | 패널 우클릭 → 검사 → Console의 `[DIRECTOR'S CUT] 저장 실패` |

## 7. 테스트

```bash
node --test tests/*.test.js
```

Node.js 18 이상만 있으면 됩니다. `package.json`은 테스트용이고 익스텐션 실행에는 쓰이지 않습니다.
