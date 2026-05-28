import { EventEmitter } from "events";

export type LogEntry = {
  deploymentId: string;
  line: string;
  ts: number;
};

class LogBus extends EventEmitter {
  append(deploymentId: string, line: string) {
    const entry: LogEntry = { deploymentId, line, ts: Date.now() };
    this.emit(`log:${deploymentId}`, entry);
    this.emit("log", entry);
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
