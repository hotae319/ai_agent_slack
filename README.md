# AI Agent Slack — Alex

Slack 워크스페이스에 AI 팀원 **Alex**를 추가하는 자율 에이전트 시스템입니다.
@Alex를 멘션해서 작업을 요청하면, Claude Code CLI가 자율적으로 처리하고 결과를 스레드에 보고합니다.

---

## 작동 방식

```
사용자: @Alex 파이썬 스크립트 작성해줘
  └─> 👀 반응 추가 + "👍 Got it!" 응답
      └─> Claude Code CLI 실행 (my-agent/ 디렉토리 기준)
          └─> 30초마다 🔄 진행 상황 업데이트
              └─> 완료: ✅ 결과 스레드 게시 + 파일 업로드
                  실패: ❌ 에러 메시지 게시
```

### 상태 이모지
| 이모지 | 의미 |
|--------|------|
| 👀 | 작업 인식, 처리 시작 |
| 👍 | 작업 승인, 진행 중 |
| 🔄 | 장시간 작업 진행 상황 업데이트 |
| ✅ | 완료 |
| ❌ | 오류 발생 |

---

## 디렉토리 구조

```
ai_agent_slack/
├── my-agent/                    # 에이전트 설정 (서버 아님, 설정 파일 모음)
│   ├── CLAUDE.md                # Alex의 성격, 행동 규칙, 응답 형식
│   ├── .claude/
│   │   └── settings.json        # MCP 서버 설정 (filesystem, slack, github)
│   ├── skills/
│   │   └── general/
│   │       └── SKILL.md         # 파일 생성, 코드 생성, 분석, 보고서 작성 등
│   ├── knowledge/
│   │   └── company-info.md      # 회사/도메인 지식 (커스터마이징 필요)
│   └── workspace/               # 작업 결과물 저장 디렉토리
│
└── slack-agent-bot/             # Slack 봇 서버 (Node.js + TypeScript)
    ├── src/
    │   ├── index.ts             # 앱 초기화, 시작, 종료 처리
    │   ├── claude-runner.ts     # Claude Code CLI 자식 프로세스 실행
    │   ├── slack-handlers.ts    # @멘션 이벤트 처리, 파일 업로드
    │   ├── task-queue.ts        # 동시 작업 추적 및 관리
    │   └── utils.ts             # 로깅, 파일 헬퍼, 텍스트 유틸
    ├── .env.example             # 환경 변수 템플릿
    ├── slack-agent.service      # systemd 서비스 파일 (Linux 배포용)
    ├── package.json
    └── tsconfig.json
```

**핵심 차이:**
- `slack-agent-bot` → 항상 실행 중인 서버. Slack 이벤트를 받아서 Claude를 실행하고 결과를 전송
- `my-agent` → 설정 파일 모음. Claude가 작업할 때 이 폴더를 기준으로 동작

---

## 사전 요구사항

- **Node.js 18+**
- **Claude Code CLI** — 설치 및 인증 완료 (`claude` 명령어가 PATH에 있어야 함)
  ```bash
  # 설치 확인
  claude --version
  ```
- **Slack 워크스페이스** — 앱을 만들 수 있는 권한

---

## 1단계 — Slack 앱 생성

### 1. Slack API 콘솔 접속
[https://api.slack.com/apps](https://api.slack.com/apps) → **"Create New App"** → **"From manifest"**

### 2. 아래 YAML 매니페스트 붙여넣기

```yaml
display_information:
  name: Alex
  description: Autonomous AI agent powered by Claude Code
  background_color: "#2c2d30"
features:
  bot_user:
    display_name: Alex
    always_online: true
oauth_config:
  scopes:
    bot:
      - app_mentions:read
      - channels:history
      - channels:read
      - chat:write
      - files:read
      - files:write
      - groups:history
      - groups:read
      - reactions:read
      - reactions:write
      - users:read
settings:
  event_subscriptions:
    bot_events:
      - app_mention
  interactivity:
    is_enabled: false
  org_deploy_enabled: false
  socket_mode_enabled: true
  token_rotation_enabled: false
```

### 3. 워크스페이스에 설치
**"Install to Workspace"** 클릭 후 권한 승인

### 4. 토큰 수집

| 토큰 | 위치 | 형식 |
|------|------|------|
| Bot Token | Settings → OAuth & Permissions | `xoxb-...` |
| Signing Secret | Settings → Basic Information | 32자 문자열 |
| App-Level Token | Settings → Basic Information → Generate Token (scope: `connections:write`) | `xapp-...` |

---

## 2단계 — 설치 및 설정

```bash
git clone https://github.com/hotae319/ai_agent_slack.git
cd ai_agent_slack/slack-agent-bot

# 의존성 설치 및 빌드
npm install
npm run build

# 환경 변수 설정
cp .env.example .env
```

`.env` 파일 편집:

```env
SLACK_BOT_TOKEN=xoxb-your-bot-token
SLACK_APP_TOKEN=xapp-your-app-token
SLACK_SIGNING_SECRET=your-signing-secret
ANTHROPIC_API_KEY=your-anthropic-api-key

AGENT_DIR=/path/to/ai_agent_slack/my-agent
WORKSPACE_DIR=/path/to/ai_agent_slack/my-agent/workspace
```

> `AGENT_DIR`는 클론받은 `my-agent/` 폴더의 절대 경로로 설정하세요.

---

## 3단계 — 실행

### 로컬 개발

```bash
cd slack-agent-bot
npm run dev       # ts-node로 직접 실행 (로그 출력)
```

### 프로덕션

```bash
npm run build
npm start

# 터미널 종료 후에도 유지하려면
nohup npm start > bot.log 2>&1 &

# 또는 pm2 사용
npm install -g pm2
pm2 start dist/index.js --name alex
pm2 save && pm2 startup
```

### Linux systemd 서비스

```bash
# service 파일 복사 (경로/유저 확인 후)
sudo cp slack-agent.service /etc/systemd/system/

sudo systemctl daemon-reload
sudo systemctl enable slack-agent
sudo systemctl start slack-agent

# 로그 확인
sudo journalctl -u slack-agent -f
```

---

## 4단계 — Alex를 채널에 초대

```
/invite @Alex
```

---

## 사용 예시

### 코드 생성
```
@Alex CSV 파일을 읽어서 통계 요약을 출력하는 Python 스크립트 작성해줘
```

### 보고서 작성
```
@Alex REST API와 GraphQL의 트레이드오프를 비교하는 한 페이지 보고서 써줘
```

### 데이터 분석
```
@Alex 아래 데이터 분석해서 주요 트렌드 알려줘:
Name,Sales,Month
Alice,1200,Jan
Bob,950,Jan
Alice,1400,Feb
```

### 스크립트 작성
```
@Alex ~/projects 폴더를 타임스탬프 붙여서 ~/backups에 백업하는 bash 스크립트 만들어줘
```

### 장시간 작업
```
@Alex 주요 오픈소스 LLM 프레임워크 10개를 조사해서 비교표 만들어줘
```

30초 이상 걸리는 작업은 자동으로 진행 상황을 업데이트하고, 완료 시 `workspace/`에 저장된 파일을 Slack에 업로드합니다.

---

## Alex 커스터마이징

| 파일 | 역할 |
|------|------|
| `my-agent/CLAUDE.md` | Alex의 이름, 성격, 응답 형식, 행동 규칙 |
| `my-agent/knowledge/*.md` | 회사 정보, 도메인 지식 추가 |
| `my-agent/skills/` | 작업 유형별 스킬 정의 추가 |
| `my-agent/.claude/settings.json` | MCP 서버 연동 설정 |

**에이전트 이름 변경:**
1. `my-agent/CLAUDE.md` → `Name: Alex` 수정
2. Slack 앱 설정 → App name, Bot display name 수정

---

## Slack 봇 권한 (Bot Token Scopes)

| Scope | 용도 |
|-------|------|
| `app_mentions:read` | @멘션 이벤트 수신 |
| `channels:history` | 채널 메시지 히스토리 읽기 |
| `channels:read` | 채널 목록 조회 |
| `chat:write` | 메시지 전송 |
| `files:read` | 업로드된 파일 읽기 |
| `files:write` | 결과 파일 업로드 |
| `groups:history` | 비공개 채널 히스토리 |
| `groups:read` | 비공개 채널 목록 |
| `reactions:read` | 이모지 반응 읽기 |
| `reactions:write` | 이모지 반응 추가/제거 |
| `users:read` | 사용자 표시 이름 조회 |

---

## 트러블슈팅

### 봇이 @멘션에 응답하지 않음
- Alex가 채널에 초대되어 있는지 확인: `/invite @Alex`
- Slack 앱 설정에서 Socket Mode가 활성화되어 있는지 확인
- `SLACK_APP_TOKEN`이 `xapp-`으로 시작하는지 확인

### "Failed to start Claude Code CLI" 오류
```bash
which claude          # PATH에 있는지 확인
claude --version      # 설치 및 인증 확인
```
경로가 다르면 `.env`에 `CLAUDE_COMMAND=/full/path/to/claude` 추가

### 작업이 즉시 실패함
- `.env`의 `AGENT_DIR` 경로가 실제로 존재하는지 확인
- `AGENT_DIR/CLAUDE.md` 파일이 있는지 확인
- `npm run dev`로 실행해서 콘솔 로그 확인

### 파일이 업로드되지 않음
- `WORKSPACE_DIR`가 존재하고 쓰기 권한이 있는지 확인
- 파일이 최근 10분 이내에 수정된 것이어야 업로드됨
- 작업당 최대 5개 파일까지 업로드

---

## 기술 스택

- **Runtime**: Node.js 18+, TypeScript (ES2022, strict mode)
- **Slack SDK**: `@slack/bolt` (Socket Mode)
- **AI**: Claude Code CLI (`claude --print -p`)
- **동시성**: 최대 5개 작업 병렬 처리 (설정 가능)
