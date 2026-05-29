import { EventEmitter } from "events";

export type LogEntry = {
  deploymentId: string;
  line: string;
  ts: number;
};

const MAX_LINES_PER_DEPLOYMENT = 2000;

class LogBus extends EventEmitter {
  private buffers = new Map<string, LogEntry[]>();

  append(deploymentId: string, line: string) {
    const entry: LogEntry = { deploymentId, line, ts: Date.now() };
    const buf = this.buffers.get(deploymentId) ?? [];
    buf.push(entry);
    if (buf.length > MAX_LINES_PER_DEPLOYMENT) {
      buf.splice(0, buf.length - MAX_LINES_PER_DEPLOYMENT);
    }
    this.buffers.set(deploymentId, buf);
    this.emit(`log:${deploymentId}`, entry);
    this.emit("log", entry);
  }

  getHistory(deploymentId: string): LogEntry[] {
    return [...(this.buffers.get(deploymentId) ?? [])];
  }

  subscribe(
    deploymentId: string,
    listener: (entry: LogEntry) => void
  ): () => void {
    const event = `log:${deploymentId}`;
    this.on(event, listener);
    return () => this.off(event, listener);
  }
}

export const logBus = new LogBus();

export function log(deploymentId: string, message: string) {
  const line = `[${new Date().toISOString()}] ${message}`;
  console.log(`[${deploymentId}] ${message}`);
  logBus.append(deploymentId, line);
}
