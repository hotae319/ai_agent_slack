# AI Agent Slack — Alex

An autonomous AI agent system that adds **Alex** as a team member in your Slack workspace.
Mention @Alex with any task, and it will work on it autonomously using Claude Code CLI, then report back in the thread.

---

## How It Works

```
User: @Alex write a Python script for me
  └─> 👀 reaction added + "👍 Got it!" reply
      └─> Claude Code CLI spawned (working in my-agent/ directory)
          └─> 🔄 progress updates every 30s for long tasks
              └─> Done:  ✅ result posted in thread + files uploaded
                  Error: ❌ error message posted in thread
```

### Status Emoji

| Emoji | Meaning |
|-------|---------|
| 👀 | Task received, starting work |
| 👍 | Task acknowledged, in progress |
| 🔄 | Progress update for long-running tasks |
| ✅ | Completed |
| ❌ | Error occurred |

---

## Repository Structure

```
ai_agent_slack/
├── my-agent/                    # Agent configuration (not a server — just config files)
│   ├── CLAUDE.md                # Alex's personality, rules, and response format
│   ├── .claude/
│   │   └── settings.json        # MCP server config (filesystem, slack, github)
│   ├── skills/
│   │   └── general/
│   │       └── SKILL.md         # Skill definitions: file creation, code gen, analysis, reports
│   ├── knowledge/
│   │   └── company-info.md      # Company/domain knowledge (customize this)
│   └── workspace/               # Output directory for task-generated files
│
└── slack-agent-bot/             # Slack bot server (Node.js + TypeScript)
    ├── src/
    │   ├── index.ts             # App initialization, startup, graceful shutdown
    │   ├── claude-runner.ts     # Spawns Claude Code CLI as a child process
    │   ├── slack-handlers.ts    # Handles @mention events, posts results, uploads files
    │   ├── task-queue.ts        # Concurrent task tracking and management
    │   └── utils.ts             # Logging, file helpers, text utilities
    ├── .env.example             # Environment variable template
    ├── slack-agent.service      # systemd unit file (for Linux server deployment)
    ├── package.json
    └── tsconfig.json
```

**Key distinction:**
- `slack-agent-bot` — The always-running server. Receives Slack events, runs Claude, and sends results back.
- `my-agent` — A folder of config files. Claude reads these to know how to behave as Alex.

---

## Prerequisites

- **Node.js 18+**
- **Claude Code CLI** — installed and authenticated (`claude` must be in PATH)
  ```bash
  claude --version   # verify installation
  ```
- **Slack workspace** — with permission to create apps

---

## Step 1 — Create the Slack App

### 1. Go to the Slack API Console
Visit [https://api.slack.com/apps](https://api.slack.com/apps) → **"Create New App"** → **"From manifest"**

### 2. Paste this YAML manifest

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

### 3. Install to your workspace
Click **"Install to Workspace"** and authorize.

### 4. Collect your credentials

| Token | Location | Format |
|-------|----------|--------|
| Bot Token | Settings → OAuth & Permissions | `xoxb-...` |
| Signing Secret | Settings → Basic Information | 32-char string |
| App-Level Token | Settings → Basic Information → Generate Token (scope: `connections:write`) | `xapp-...` |

---

## Step 2 — Install & Configure

```bash
git clone https://github.com/hotae319/ai_agent_slack.git
cd ai_agent_slack/slack-agent-bot

npm install
npm run build

cp .env.example .env
```

Edit `.env` with your credentials:

```env
SLACK_BOT_TOKEN=xoxb-your-bot-token
SLACK_APP_TOKEN=xapp-your-app-token
SLACK_SIGNING_SECRET=your-signing-secret
ANTHROPIC_API_KEY=your-anthropic-api-key

AGENT_DIR=/path/to/ai_agent_slack/my-agent
WORKSPACE_DIR=/path/to/ai_agent_slack/my-agent/workspace
```

> Set `AGENT_DIR` to the absolute path of the cloned `my-agent/` folder.

---

## Step 3 — Run the Bot

### Local development

```bash
cd slack-agent-bot
npm run dev       # runs with ts-node, shows live logs
```

### Production

```bash
npm run build
npm start

# Keep running after terminal closes
nohup npm start > bot.log 2>&1 &

# Or use pm2
npm install -g pm2
pm2 start dist/index.js --name alex
pm2 save && pm2 startup
```

### Linux systemd service

```bash
sudo cp slack-agent.service /etc/systemd/system/

sudo systemctl daemon-reload
sudo systemctl enable slack-agent
sudo systemctl start slack-agent

# Follow logs
sudo journalctl -u slack-agent -f
```

---

## Step 4 — Invite Alex to a Channel

```
/invite @Alex
```

---

## Usage Examples

### Code generation
```
@Alex write a Python script that reads a CSV file and prints a summary of each column
```

### Report writing
```
@Alex write a one-page report comparing the tradeoffs between REST and GraphQL
```

### Data analysis
```
@Alex analyze this data and tell me the key trends:
Name,Sales,Month
Alice,1200,Jan
Bob,950,Jan
Alice,1400,Feb
```

### Shell scripting
```
@Alex create a bash script that backs up ~/projects to ~/backups with a timestamp
```

### Long-running research task
```
@Alex research the top 10 open-source LLM frameworks and create a comparison table
```

For tasks longer than 30 seconds, Alex automatically posts progress updates. On completion, any files saved to `workspace/` are uploaded directly to the Slack thread.

---

## Customizing Alex

| File | Purpose |
|------|---------|
| `my-agent/CLAUDE.md` | Alex's name, personality, response format, and rules |
| `my-agent/knowledge/*.md` | Add company info, domain knowledge, or internal docs |
| `my-agent/skills/` | Add skill definitions for specific task types |
| `my-agent/.claude/settings.json` | Configure MCP server integrations |

**To rename the agent:**
1. Edit `my-agent/CLAUDE.md` → change `Name: Alex`
2. Update the Slack app → App name and Bot display name

---

## Slack Bot Token Scopes

| Scope | Purpose |
|-------|---------|
| `app_mentions:read` | Receive @mention events |
| `channels:history` | Read channel message history |
| `channels:read` | List channels Alex is in |
| `chat:write` | Post messages |
| `files:read` | Read uploaded files |
| `files:write` | Upload result files to Slack |
| `groups:history` | Read private channel history |
| `groups:read` | List private channels |
| `reactions:read` | Read emoji reactions |
| `reactions:write` | Add/remove emoji reactions |
| `users:read` | Resolve user display names |

---

## Troubleshooting

**Bot doesn't respond to @mentions**
- Make sure Alex is invited to the channel: `/invite @Alex`
- Confirm Socket Mode is enabled in your Slack app settings
- Verify `SLACK_APP_TOKEN` starts with `xapp-`

**"Failed to start Claude Code CLI"**
```bash
which claude        # confirm it's in PATH
claude --version    # confirm it's installed and authenticated
```
If the path differs, set `CLAUDE_COMMAND=/full/path/to/claude` in `.env`

**Tasks fail immediately**
- Check that `AGENT_DIR` in `.env` points to a real directory
- Confirm `AGENT_DIR/CLAUDE.md` exists
- Run `npm run dev` and check the console for error details

**Files not uploading**
- Confirm `WORKSPACE_DIR` exists and is writable
- Only files modified within the last 10 minutes are uploaded
- Maximum 5 files are uploaded per task

---

## Tech Stack

- **Runtime**: Node.js 18+, TypeScript (ES2022, strict mode)
- **Slack SDK**: `@slack/bolt` with Socket Mode
- **AI Engine**: Claude Code CLI (`claude --print -p`)
- **Concurrency**: Up to 5 parallel tasks (configurable via `MAX_CONCURRENT_TASKS`)
