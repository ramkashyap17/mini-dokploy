import type { Server } from "http";
import { WebSocketServer } from "ws";
import { logBus } from "./logs";

type ServerWithWss = Server & { wss?: WebSocketServer };

export function attachLogWebSocket(server: Server) {
  const s = server as ServerWithWss;
  if (s.wss) return;

  const wss = new WebSocketServer({ noServer: true });
  s.wss = wss;

  server.on("upgrade", (request, socket, head) => {
    const url = new URL(request.url ?? "", "http://localhost");
    if (!url.pathname.startsWith("/api/logs")) return;

    const deploymentId = url.searchParams.get("deploymentId");
    if (!deploymentId) {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      const unsubscribe = logBus.subscribe(deploymentId, (entry) => {
        if (ws.readyState === ws.OPEN) {
          ws.send(JSON.stringify({ line: entry.line, ts: entry.ts }));
        }
      });
      ws.on("close", unsubscribe);
    });
  });
}
