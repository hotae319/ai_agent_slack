# Alex — Slack AI Agent Bot

Alex is an autonomous AI agent that lives in your Slack workspace as a team member. @mention Alex with a task, and it will work on it using Claude Code CLI, then report back with results.

## How It Works

```
User @mentions Alex  →  Bot acknowledges (👀)
                     →  Spawns Claude Code CLI
                     →  Posts progress updates every 30s
                     →  Reports results in thread (✅ or ❌)
                     →  Uploads generated files
```

---

## Prerequisites

- Node.js 18+
- [Claude Code CLI](https://docs.anthropic.com/en/docs/claude-code) installed and authenticated (`claude` in PATH)
- A Slack workspace where you can create apps

---

## 1. Create the Slack App

### Step 1 — Go to Slack API Console
Visit [https://api.slack.com/apps](https://api.slack.com/apps) and click **"Create New App"** → **"From manifest"**.

### Step 2 — Paste this manifest (YAML)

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

### Step 3 — Install to Workspace
Click **"Install to Workspace"** and authorize.

### Step 4 — Collect Credentials
From your app settings, copy:
- **Bot Token** (`xoxb-...`) → Settings → OAuth & Permissions
- **Signing Secret** → Settings → Basic Information
- **App-Level Token** (`xapp-...`) → Settings → Basic Information → Generate Token (scope: `connections:write`)

---

## 2. Install the Bot

```bash
cd ~/slack-agent-bot
npm install
npm run build
```

---

## 3. Configure Environment

```bash
cp .env.example .env
```

Edit `.env` with your credentials:

```env
SLACK_BOT_TOKEN=xoxb-your-bot-token
SLACK_APP_TOKEN=xapp-your-app-token
SLACK_SIGNING_SECRET=your-signing-secret
ANTHROPIC_API_KEY=your-anthropic-api-key

AGENT_DIR=/home/hotae319/my-agent
WORKSPACE_DIR=/home/hotae319/my-agent/workspace
```

---

## 4. Run the Bot

### Development (with logs)
```bash
cd ~/slack-agent-bot
npm run dev
```

### Production (compiled)
```bash
npm run build
npm start
```

### As a Systemd Service (Linux)
```bash
# Copy service file
sudo cp slack-agent.service /etc/systemd/system/

# Edit paths/user if needed
sudo nano /etc/systemd/system/slack-agent.service

# Enable and start
sudo systemctl daemon-reload
sudo systemctl enable slack-agent
sudo systemctl start slack-agent

# Check status
sudo systemctl status slack-agent
sudo journalctl -u slack-agent -f
```

---

## 5. Add Alex to a Channel

In Slack, invite Alex to a channel:
```
/invite @Alex
```

---

## Usage Examples

### Basic task
```
@Alex write a Python script that reads a CSV file and outputs a summary
```

### Code generation
```
@Alex create a bash script to backup the ~/projects directory to ~/backups with a timestamp
```

### Report writing
```
@Alex write a one-page report about the tradeoffs between REST and GraphQL APIs
```

### Data analysis
```
@Alex analyze this data and tell me the key trends:
Name,Sales,Month
Alice,1200,Jan
Bob,950,Jan
Alice,1400,Feb
```

### Long-running task with progress updates
```
@Alex research the top 10 open source LLM frameworks and create a comparison table
```

Alex will:
1. Acknowledge with 👀 and reply "👍 Got it!"
2. Post progress every 30 seconds for long tasks
3. Complete with ✅ and upload any generated files
4. React with ❌ and explain if something goes wrong

---

## Project Structure

```
~/slack-agent-bot/         ← Bot server
├── src/
│   ├── index.ts           ← Entry point, app initialization
│   ├── claude-runner.ts   ← Spawns Claude Code CLI
│   ├── slack-handlers.ts  ← Handles @mentions, uploads files
│   ├── task-queue.ts      ← Tracks concurrent tasks
│   └── utils.ts           ← Logging, file helpers
├── .env                   ← Your credentials (git-ignored)
└── dist/                  ← Compiled output

~/my-agent/                ← Agent configuration
├── CLAUDE.md              ← Alex's personality & instructions
├── .claude/settings.json  ← MCP servers
├── skills/general/        ← Task skill definitions
├── knowledge/             ← Company/domain knowledge
└── workspace/             ← Output files from tasks
```

---

## Slack App Permissions Reference

| Scope | Purpose |
|-------|---------|
| `app_mentions:read` | Receive @mention events |
| `channels:history` | Read channel message history |
| `channels:read` | List channels Alex is in |
| `chat:write` | Post messages |
| `files:read` | Read uploaded files |
| `files:write` | Upload result files |
| `groups:history` | Read private channel history |
| `groups:read` | List private channels |
| `reactions:read` | Read message reactions |
| `reactions:write` | Add/remove emoji reactions |
| `users:read` | Look up user display names |

---

## Troubleshooting

### "Failed to start Claude Code CLI"
- Verify `claude` is in PATH: `which claude`
- Check Claude Code is authenticated: `claude --version`
- Set `CLAUDE_COMMAND` in `.env` to the full path if needed

### Bot doesn't respond to @mentions
- Check Alex is invited to the channel: `/invite @Alex`
- Verify Socket Mode is enabled in the Slack app settings
- Check `SLACK_APP_TOKEN` starts with `xapp-`

### Tasks fail immediately
- Check `AGENT_DIR` points to a valid directory
- Ensure `CLAUDE.md` exists in the agent directory
- Run `npm run dev` and watch the console logs

### Files not uploading
- Check `WORKSPACE_DIR` exists and is writable
- Files must be modified within the last 10 minutes to upload
- Max 5 files uploaded per task

### Rate limits
- Slack has rate limits on API calls; the bot handles this gracefully
- For high-volume usage, consider upgrading your Slack plan

---

## Customizing Alex

- **Personality**: Edit `~/my-agent/CLAUDE.md`
- **Knowledge base**: Add `.md` files to `~/my-agent/knowledge/`
- **Skills**: Add skill files to `~/my-agent/skills/`
- **MCP servers**: Update `~/my-agent/.claude/settings.json`
- **Progress interval**: Change `PROGRESS_INTERVAL_MS` in `src/slack-handlers.ts`
- **Task timeout**: Change `timeoutMs` in the `runClaude` call in `src/slack-handlers.ts`
