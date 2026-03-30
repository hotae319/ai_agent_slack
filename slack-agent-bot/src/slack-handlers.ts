import type { App } from "@slack/bolt";
import type { WebClient } from "@slack/web-api";
import * as fs from "fs";
import * as path from "path";
import { TaskQueue } from "./task-queue";
import { runClaude, buildPrompt } from "./claude-runner";
import {
  extractTask,
  truncate,
  formatDuration,
  findRecentFiles,
  getFiletype,
  logger,
} from "./utils";

const AGENT_DIR = process.env.AGENT_DIR ?? path.join(process.env.HOME ?? "~", "my-agent");
const WORKSPACE_DIR = process.env.WORKSPACE_DIR ?? path.join(AGENT_DIR, "workspace");
const MAX_FILES_PER_TASK = 5;
const FILE_AGE_MINUTES = 10;
const PROGRESS_INTERVAL_MS = 30_000; // post progress every 30s

/**
 * Load agent context (CLAUDE.md + knowledge files) once at startup.
 */
export function loadAgentContext(): string {
  const parts: string[] = [];

  const claudeMd = path.join(AGENT_DIR, "CLAUDE.md");
  if (fs.existsSync(claudeMd)) {
    parts.push("## Agent Instructions (CLAUDE.md)\n" + fs.readFileSync(claudeMd, "utf-8"));
  }

  const knowledgeDir = path.join(AGENT_DIR, "knowledge");
  if (fs.existsSync(knowledgeDir)) {
    for (const file of fs.readdirSync(knowledgeDir)) {
      if (file.endsWith(".md")) {
        const content = fs.readFileSync(path.join(knowledgeDir, file), "utf-8");
        parts.push(`## Knowledge: ${file}\n${content}`);
      }
    }
  }

  return parts.join("\n\n---\n\n");
}

/**
 * Register all Slack event handlers on the app.
 */
export function registerHandlers(
  app: App,
  taskQueue: TaskQueue,
  agentContext: string
): void {
  // Handle @mentions of the bot
  app.event("app_mention", async ({ event, client, say }) => {
    const { text, channel, ts: message_ts, thread_ts, user } = event as {
      text: string;
      channel: string;
      ts: string;
      thread_ts?: string;
      user: string;
    };

    const replyThread = thread_ts ?? message_ts;
    const taskText = extractTask(text);

    if (!taskText) {
      await say({
        text: "👋 Hi! @mention me with a task and I'll get right on it.",
        thread_ts: replyThread,
      });
      return;
    }

    // Check capacity
    if (!taskQueue.canAccept()) {
      await say({
        text: "⚠️ I'm at capacity right now. Please try again in a moment.",
        thread_ts: replyThread,
      });
      return;
    }

    // Resolve user display name
    let displayName = user;
    try {
      const userInfo = await client.users.info({ user });
      displayName =
        userInfo.user?.profile?.display_name ||
        userInfo.user?.real_name ||
        user;
    } catch {
      // fall back to user ID
    }

    // Create task record
    const task = taskQueue.create({
      channel,
      thread_ts: replyThread,
      message_ts,
      user: displayName,
      taskText,
    });

    // Add 👀 reaction to the original message
    try {
      await client.reactions.add({
        channel,
        timestamp: message_ts,
        name: "eyes",
      });
    } catch {
      // non-fatal
    }

    // Send acknowledgment in thread
    let ackTs: string | undefined;
    try {
      const ackResp = await say({
        text: `👍 Got it, <@${user}>! Working on:\n> ${truncate(taskText, 200)}\n\nI'll update you here when done.`,
        thread_ts: replyThread,
      });
      ackTs = ackResp.ts as string | undefined;
    } catch (e) {
      logger.error("Failed to send ack message", e);
    }

    // Run the task asynchronously
    runTask({
      app,
      client,
      task: { ...task, id: task.id },
      taskQueue,
      agentContext,
      displayName,
      ackTs,
    }).catch((e) => logger.error(`Unhandled error in runTask ${task.id}`, e));
  });
}

interface RunTaskParams {
  app: App;
  client: WebClient;
  task: ReturnType<TaskQueue["create"]>;
  taskQueue: TaskQueue;
  agentContext: string;
  displayName: string;
  ackTs?: string;
}

async function runTask({
  app: _app,
  client,
  task,
  taskQueue,
  agentContext,
  displayName,
  ackTs,
}: RunTaskParams) {
  taskQueue.setRunning(task.id);

  // Set up a progress updater for long-running tasks
  let lastProgressUpdate = Date.now();
  let progressTimer: ReturnType<typeof setInterval> | undefined;

  progressTimer = setInterval(async () => {
    const elapsed = formatDuration(Date.now() - task.started_at.getTime());
    try {
      if (ackTs) {
        await client.chat.update({
          channel: task.channel,
          ts: ackTs,
          text: `🔄 Still working on your task... (${elapsed} elapsed)\n> ${truncate(task.taskText, 200)}`,
        });
      } else {
        await client.chat.postMessage({
          channel: task.channel,
          thread_ts: task.thread_ts,
          text: `🔄 Still working... (${elapsed} elapsed)`,
        });
      }
      lastProgressUpdate = Date.now();
    } catch {
      // non-fatal
    }
  }, PROGRESS_INTERVAL_MS);

  try {
    const prompt = buildPrompt({
      taskText: task.taskText,
      agentContext,
      slackUser: displayName,
      channel: task.channel,
      workspaceDir: WORKSPACE_DIR,
    });

    const result = await runClaude({
      prompt,
      agentDir: AGENT_DIR,
      timeoutMs: 5 * 60 * 1000,
    });

    clearInterval(progressTimer);

    if (result.success) {
      taskQueue.setCompleted(task.id, result.output);
      await handleSuccess({ client, task, result, displayName });
    } else {
      taskQueue.setFailed(task.id, result.error ?? "Unknown error");
      await handleFailure({ client, task, error: result.error ?? "Unknown error" });
    }
  } catch (err) {
    clearInterval(progressTimer);
    const errorMsg = err instanceof Error ? err.message : String(err);
    taskQueue.setFailed(task.id, errorMsg);
    await handleFailure({ client, task, error: errorMsg });
  }
}

async function handleSuccess({
  client,
  task,
  result,
  displayName,
}: {
  client: WebClient;
  task: ReturnType<TaskQueue["create"]>;
  result: { output: string; durationMs: number };
  displayName: string;
}) {
  const duration = formatDuration(result.durationMs);
  const summary = truncate(result.output, 2800);

  // Update reactions: remove 👀, add ✅
  try {
    await client.reactions.remove({
      channel: task.channel,
      timestamp: task.message_ts,
      name: "eyes",
    });
  } catch { /* already removed */ }
  try {
    await client.reactions.add({
      channel: task.channel,
      timestamp: task.message_ts,
      name: "white_check_mark",
    });
  } catch { /* already added */ }

  // Post result in thread
  await client.chat.postMessage({
    channel: task.channel,
    thread_ts: task.thread_ts,
    text: `✅ Done! (${duration})\n\n${summary}`,
  });

  // Upload any recently modified files from workspace
  const recentFiles = findRecentFiles(WORKSPACE_DIR, FILE_AGE_MINUTES, MAX_FILES_PER_TASK);
  for (const filePath of recentFiles) {
    try {
      const fileContent = fs.readFileSync(filePath);
      const filename = path.basename(filePath);
      await client.files.uploadV2({
        channel_id: task.channel,
        thread_ts: task.thread_ts,
        filename,
        file: fileContent,
        title: filename,
        filetype: getFiletype(filePath),
      });
      logger.info(`Uploaded file: ${filename}`);
    } catch (e) {
      logger.warn(`Failed to upload ${filePath}: ${e}`);
    }
  }
}

async function handleFailure({
  client,
  task,
  error,
}: {
  client: WebClient;
  task: ReturnType<TaskQueue["create"]>;
  error: string;
}) {
  // Update reactions: remove 👀, add ❌
  try {
    await client.reactions.remove({
      channel: task.channel,
      timestamp: task.message_ts,
      name: "eyes",
    });
  } catch { /* already removed */ }
  try {
    await client.reactions.add({
      channel: task.channel,
      timestamp: task.message_ts,
      name: "x",
    });
  } catch { /* already added */ }

  const errorMsg = truncate(error, 1500);
  await client.chat.postMessage({
    channel: task.channel,
    thread_ts: task.thread_ts,
    text: `❌ Hit an error while working on your task:\n\`\`\`\n${errorMsg}\n\`\`\`\nPlease check the setup or try rephrasing the task.`,
  });
}
