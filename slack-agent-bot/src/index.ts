import * as dotenv from "dotenv";
dotenv.config();

import { App, LogLevel } from "@slack/bolt";
import { TaskQueue } from "./task-queue";
import { loadAgentContext, registerHandlers } from "./slack-handlers";
import { logger } from "./utils";

// Validate required environment variables
const required = ["SLACK_BOT_TOKEN", "SLACK_APP_TOKEN", "SLACK_SIGNING_SECRET"];
for (const key of required) {
  if (!process.env[key]) {
    logger.error(`Missing required environment variable: ${key}`);
    process.exit(1);
  }
}

const maxConcurrent = parseInt(process.env.MAX_CONCURRENT_TASKS ?? "5", 10);

// Initialize Slack app with Socket Mode
const app = new App({
  token: process.env.SLACK_BOT_TOKEN!,
  signingSecret: process.env.SLACK_SIGNING_SECRET!,
  socketMode: true,
  appToken: process.env.SLACK_APP_TOKEN!,
  // Reduce default log noise
  logLevel: process.env.NODE_ENV === "development" ? LogLevel.DEBUG : LogLevel.ERROR,
});

// Initialize task queue
const taskQueue = new TaskQueue(maxConcurrent);

// Load agent context from CLAUDE.md and knowledge files
logger.info("Loading agent context...");
const agentContext = loadAgentContext();
logger.info(`Agent context loaded (${agentContext.length} chars)`);

// Register event handlers
registerHandlers(app, taskQueue, agentContext);

// Periodically clean up stale completed tasks (every hour)
setInterval(() => {
  taskQueue.cleanup();
  logger.info(`Task queue cleaned up. Status: ${taskQueue.summary()}`);
}, 60 * 60 * 1000);

// Graceful shutdown
process.on("SIGTERM", async () => {
  logger.info("Received SIGTERM, shutting down...");
  await app.stop();
  process.exit(0);
});

process.on("SIGINT", async () => {
  logger.info("Received SIGINT, shutting down...");
  await app.stop();
  process.exit(0);
});

// Start the bot
(async () => {
  try {
    await app.start();
    logger.info("⚡ Alex (Slack agent bot) is running!");
    logger.info(`Agent directory: ${process.env.AGENT_DIR ?? "~/my-agent"}`);
    logger.info(`Workspace: ${process.env.WORKSPACE_DIR ?? "~/my-agent/workspace"}`);
    logger.info(`Max concurrent tasks: ${maxConcurrent}`);
    logger.info(`Task queue: ${taskQueue.summary()}`);
  } catch (err) {
    logger.error("Failed to start bot:", err);
    process.exit(1);
  }
})();
