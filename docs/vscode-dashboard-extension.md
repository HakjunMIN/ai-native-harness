---
title: "SDLC 세션 대시보드 VS Code 확장"
description: "로컬 세션 대시보드를 하네스 설치 없이 VS Code 편집기 탭에서 보는 독립 확장의 빌드·설치·동작 안내"
---

로컬 세션 대시보드를 VS Code 편집기 탭으로 여는 독립 확장입니다. 대시보드 런타임과 화면 자산을
VSIX 안에 포함하므로, 설치한 뒤에는 하네스 체크아웃, 하네스 설치, 별도 Node.js, 로컬 서버나 포트가
필요하지 않습니다. 세션 작업 디렉터리를 Git 워크스페이스로 묶는 데 `git` 명령을 사용하므로 VS Code가
찾을 수 있는 PATH에 Git이 있어야 합니다. 하네스를 쓰지 않는 Git 워크스페이스의 에이전트 세션도
표시합니다.

## 브라우저 대시보드와 차이

| 항목 | 브라우저 대시보드 (`npm run dashboard`) | VS Code 확장 |
|---|---|---|
| 실행 위치 | 하네스 저장소에서 `127.0.0.1` 서버 실행 | VS Code 확장 호스트 안에서 직접 실행 |
| 필요 조건 | 하네스 체크아웃, Node.js 22 이상, Git | VS Code 1.101 이상, Git |
| 네트워크 | 루프백 HTTP 포트 사용 | 포트 없음, Webview 메시지로만 통신 |
| 화면·데이터 | 같은 화면 코드와 스냅샷 로직 | 같은 화면 코드와 스냅샷 로직 |
| 링크 열기 | 브라우저가 `vscode://` 링크 처리 | 현재 VS Code 제품(Stable·Insiders)으로 직접 열기 |
| 설정 저장 | 브라우저 로컬 저장소 | Webview 상태 |

두 방식은 같은 수동 연결 설정 파일(`dashboard.json`)을 공유하므로 한쪽에서 연결한 세션은 다른
쪽에도 반영됩니다.

## 빌드

VSIX는 이 저장소에서 한 번 빌드합니다. Node.js 22 이상은 빌드할 때만 필요합니다.

```bash
git clone https://github.com/HakjunMIN/ai-native-harness.git
cd ai-native-harness
npm run dashboard:vscode
```

`dist/ai-native-harness-dashboard-<버전>.vsix`가 만들어집니다. 버전은 저장소 `package.json` 버전을
따릅니다. 빌드 스크립트는 대시보드가 읽기에 사용하는 모듈만 정적 import를 따라 수집해
`runtime/` 아래에 넣고, 패키징에는 `npx`로 `@vscode/vsce@3`를 내려받아 사용합니다. 만든 VSIX
파일만 다른 PC로 옮겨 설치해도 됩니다.

## 설치와 실행

```bash
code --install-extension dist/ai-native-harness-dashboard-<버전>.vsix
```

또는 VS Code 확장 보기의 `...` 메뉴에서 **VSIX에서 설치...**를 선택합니다. 설치 후 명령 팔레트에서
**SDLC Dashboard: SDLC 대시보드 열기**를 실행하면 `SDLC 대시보드` 탭이 열립니다. 이미 열려 있으면
기존 탭으로 이동합니다.

## 표시 범위

- 사용자 홈의 `.copilot`, `.claude`, `.codex` 세션 파일에서 Git 워크스페이스별로 세션을 모읍니다.
- 하네스 run(`docs/sdlc/<ID>/state.json`)이 있는 워크스페이스는 브라우저 대시보드와 같이 run 진행,
  게이트, 스킬·리뷰·검증 요약과 세션 연결을 보여 줍니다.
- run이 없는 워크스페이스의 세션은 **하네스 run 없음**으로 표시하고 세션 정보만 보여 줍니다. 이런
  세션은 **run 미연결** 필터에 포함되지 않으며 연결 패널도 표시하지 않습니다.
- 승인 상태를 표시하지만 승인하거나 run 상태를 변경하지 않습니다. 세션 내용은 외부로 업로드되지
  않습니다.

## 원격 개발과 신뢰

확장은 `extensionKind: ["ui"]`로 선언되어 항상 로컬 VS Code 쪽에서 실행되고 로컬 홈 디렉터리의 세션을
읽습니다. Remote SSH, WSL, Dev Container 창에서도 원격 머신이 아닌 로컬 PC의 세션을 보여 줍니다.
열린 워크스페이스 파일을 실행하지 않으므로 제한 모드(신뢰하지 않는 워크스페이스)와 가상
워크스페이스에서도 동작합니다.

## 보안

- Webview는 확장에 포함된 스크립트와 스타일만 nonce가 붙은 CSP로 불러오며, 외부 네트워크 요청을
  허용하지 않습니다.
- Webview가 보낼 수 있는 요청은 스냅샷 읽기, 세션 연결·해제, 4096자 이하 텍스트 복사,
  `vscode://file/...` 링크 열기로 제한됩니다. 그 밖의 요청과 링크는 거부합니다.

## 읽기·저장 위치

| 항목 | 위치 |
|---|---|
| 세션 | 사용자 홈 디렉터리의 `.copilot`, `.claude`, `.codex` (Windows는 `%USERPROFILE%\.copilot` 등) |
| 수동 연결 설정 (macOS) | `~/Library/Application Support/ai-native-harness/dashboard.json` |
| 수동 연결 설정 (Windows) | `%APPDATA%\ai-native-harness\dashboard.json` |
| 수동 연결 설정 (Linux) | `$XDG_CONFIG_HOME/ai-native-harness/dashboard.json` (기본 `~/.config/...`) |

## 업데이트와 제거

새 버전은 같은 방법으로 VSIX를 빌드해 다시 설치합니다. 제거는 확장 보기에서 **SDLC Session
Dashboard**를 제거하거나 다음 명령을 실행합니다.

```bash
code --uninstall-extension ai-native-harness.ai-native-harness-dashboard
```

제거해도 세션 파일과 `dashboard.json`은 그대로 남습니다.

## 유지보수자 검증

```bash
node --test tests/dashboard-vscode-extension.test.mjs
npm run test:vscode
```

`npm run test:vscode`는 임시 프로필로 로컬 VS Code를 실행해 확장을 개발 모드로 불러오고, 대시보드
탭이 CSP 아래에서 스냅샷을 정상으로 읽는지 확인합니다. VS Code 실행 파일 위치가 기본값과 다르면
`--code <경로>` 또는 `VSCODE_BINARY` 환경 변수로 지정합니다.
