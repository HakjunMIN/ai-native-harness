# SDLC Session Dashboard

로컬 GitHub Copilot CLI, Claude Code, Codex 세션을 VS Code 탭에서 읽기 전용으로 보여 주는
확장입니다. 하네스 저장소나 별도 Node.js 설치 없이 동작하며(Git은 PATH에 필요), ai-native-harness로 진행한
SDLC run이 있는 워크스페이스에서는 run 진행·게이트·리뷰·검증 요약을 함께 표시합니다.

명령 팔레트에서 **SDLC Dashboard: SDLC 대시보드 열기**를 실행합니다.

- 세션 파일은 이 컴퓨터의 홈 디렉터리(`.copilot`, `.claude`, `.codex`)에서 읽으며 외부로
  보내지 않습니다. 원격(SSH·WSL·컨테이너) 창에서도 로컬 세션을 읽습니다.
- 확장은 포트를 열지 않습니다. 화면은 VS Code Webview로 그리고 데이터는 확장 호스트가 직접
  읽습니다.
- 대시보드는 승인 상태를 표시하지만 승인하거나 run 상태를 바꾸지 않습니다. 수동으로 지정한
  세션↔run 연결만 사용자 설정 디렉터리에 저장합니다.

설치와 빌드 방법은
[대시보드 VS Code 확장 안내](https://github.com/HakjunMIN/ai-native-harness/blob/main/docs/vscode-dashboard-extension.md)를
참고하세요.
