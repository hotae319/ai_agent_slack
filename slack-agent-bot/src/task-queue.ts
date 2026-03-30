import { v4 as uuidv4 } from "uuid";
import { logger } from "./utils";

export type TaskStatus = "pending" | "running" | "completed" | "failed";

export interface Task {
  id: string;
  status: TaskStatus;
  channel: string;
  thread_ts: string;
  message_ts: string;
  user: string;
  taskText: string;
  started_at: Date;
  completed_at?: Date;
  result?: string;
  error?: string;
}

export class TaskQueue {
  private tasks = new Map<string, Task>();
  private readonly maxConcurrent: number;

  constructor(maxConcurrent = 5) {
    this.maxConcurrent = maxConcurrent;
  }

  /** Create a new task and add it to the queue. */
  create(params: Omit<Task, "id" | "status" | "started_at">): Task {
    const task: Task = {
      ...params,
      id: uuidv4(),
      status: "pending",
      started_at: new Date(),
    };
    this.tasks.set(task.id, task);
    logger.info(`Task created: ${task.id} — "${task.taskText.slice(0, 60)}..."`);
    return task;
  }

  /** Retrieve a task by ID. */
  get(id: string): Task | undefined {
    return this.tasks.get(id);
  }

  /** Update task fields. */
  update(id: string, patch: Partial<Task>): Task | undefined {
    const task = this.tasks.get(id);
    if (!task) return undefined;
    Object.assign(task, patch);
    return task;
  }

  /** Mark a task as running. */
  setRunning(id: string): void {
    this.update(id, { status: "running" });
    logger.info(`Task running: ${id}`);
  }

  /** Mark a task as completed. */
  setCompleted(id: string, result: string): void {
    this.update(id, {
      status: "completed",
      result,
      completed_at: new Date(),
    });
    logger.info(`Task completed: ${id}`);
  }

  /** Mark a task as failed. */
  setFailed(id: string, error: string): void {
    this.update(id, {
      status: "failed",
      error,
      completed_at: new Date(),
    });
    logger.error(`Task failed: ${id} — ${error.slice(0, 100)}`);
  }

  /** Count tasks currently running. */
  runningCount(): number {
    let count = 0;
    for (const task of this.tasks.values()) {
      if (task.status === "running") count++;
    }
    return count;
  }

  /** Whether we can accept a new task. */
  canAccept(): boolean {
    return this.runningCount() < this.maxConcurrent;
  }

  /** Remove completed/failed tasks older than maxAgeMs. */
  cleanup(maxAgeMs = 60 * 60 * 1000): void {
    const cutoff = Date.now() - maxAgeMs;
    for (const [id, task] of this.tasks.entries()) {
      if (
        (task.status === "completed" || task.status === "failed") &&
        task.completed_at &&
        task.completed_at.getTime() < cutoff
      ) {
        this.tasks.delete(id);
      }
    }
  }

  /** Return a summary of all tasks (for debugging). */
  summary(): string {
    const counts: Record<TaskStatus, number> = {
      pending: 0,
      running: 0,
      completed: 0,
      failed: 0,
    };
    for (const task of this.tasks.values()) {
      counts[task.status]++;
    }
    return `pending=${counts.pending} running=${counts.running} completed=${counts.completed} failed=${counts.failed}`;
  }
}
