import { spawn } from "child_process";
import * as path from "path";
import { logger } from "./utils";

export interface RunResult {
  success: boolean;
  output: string;
  error?: string;
  durationMs: number;
}

export interface RunOptions {
  /** The task prompt to send to Claude */
  prompt: string;
  /** Working directory for Claude Code (the agent dir) */
  agentDir: string;
  /** Called with incremental stdout chunks */
  onProgress?: (chunk: string) => void;
  /** Timeout in milliseconds (default: 5 minutes) */
  timeoutMs?: number;
}

/**
 * Run Claude Code CLI as a child process and return the result.
 *
 * Uses `claude --print -p "<prompt>"` which runs non-interactively
 * and prints the final response to stdout.
 */
export async function runClaude(options: RunOptions): Promise<RunResult> {
  const { prompt, agentDir, onProgress, timeoutMs = 5 * 60 * 1000 } = options;
  const startTime = Date.now();

  const claudeCmd = process.env.CLAUDE_COMMAND ?? "claude";

  return new Promise((resolve) => {
    logger.info(`Spawning Claude in ${agentDir}`);

    const child = spawn(claudeCmd, ["--print", "-p", prompt], {
      cwd: agentDir,
      env: {
        ...process.env,
        // Pass through key env vars Claude Code needs
        ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
        HOME: process.env.HOME,
        PATH: process.env.PATH,
      },
      // Do NOT use shell: true to avoid injection risks
    });

    const stdoutChunks: string[] = [];
    const stderrChunks: string[] = [];

    child.stdout.on("data", (data: Buffer) => {
      const chunk = data.toString();
      stdoutChunks.push(chunk);
      if (onProgress) {
        onProgress(chunk);
      }
    });

    child.stderr.on("data", (data: Buffer) => {
      stderrChunks.push(data.toString());
    });

    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      logger.warn(`Claude process timed out after ${timeoutMs}ms`);
    }, timeoutMs);

    child.on("close", (code) => {
      clearTimeout(timer);
      const durationMs = Date.now() - startTime;
      const output = stdoutChunks.join("").trim();
      const errOutput = stderrChunks.join("").trim();

      if (code === 0) {
        logger.info(`Claude finished successfully in ${durationMs}ms`);
        resolve({ success: true, output, durationMs });
      } else {
        const errorMsg = errOutput || `Claude exited with code ${code}`;
        logger.error(`Claude failed (code=${code}): ${errorMsg.slice(0, 200)}`);
        resolve({
          success: false,
          output,
          error: errorMsg,
          durationMs,
        });
      }
    });

    child.on("error", (err) => {
      clearTimeout(timer);
      const durationMs = Date.now() - startTime;
      logger.error(`Failed to spawn Claude: ${err.message}`);
      resolve({
        success: false,
        output: "",
        error: `Failed to start Claude Code CLI: ${err.message}. Is 'claude' installed and in PATH?`,
        durationMs,
      });
    });
  });
}

/**
 * Build the full prompt sent to Claude, combining context with the user's task.
 */
export function buildPrompt(params: {
  taskText: string;
  agentContext: string;
  slackUser: string;
  channel: string;
  workspaceDir: string;
}): string {
  const { taskText, agentContext, slackUser, channel, workspaceDir } = params;

  return `You are Alex, an autonomous AI agent operating as a Slack team member.

${agentContext}

## Current Request
- **Requested by**: ${slackUser} (via Slack)
- **Channel**: ${channel}
- **Workspace directory**: ${workspaceDir}

## Task
${taskText}

## Instructions
- Complete this task fully and autonomously
- Save any generated files to: ${workspaceDir}
- Respond with a clear summary of what you did
- Include paths of any files you created
- Keep your response under 2500 characters (details go in files)
- Use the emoji format from your personality: ✅ for success, ❌ for errors
`.trim();
}
