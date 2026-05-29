import { useEffect, useRef, useState } from "react";
import { trpc } from "@/utils/trpc";

function applyEntries(
  setLines: React.Dispatch<React.SetStateAction<string[]>>,
  entries: { line: string }[]
) {
  if (entries.length === 0) return;
  setLines((prev) => {
    const next = [...prev];
    for (const e of entries) {
      if (!next.includes(e.line)) next.push(e.line);
    }
    return next.slice(-500);
  });
}

export function LogViewer({
  deploymentId,
  open,
  active,
}: {
  deploymentId: string;
  open: boolean;
  active?: boolean;
}) {
  const [lines, setLines] = useState<string[]>([]);
  const [wsError, setWsError] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const { data: history } = trpc.deployments.getLogs.useQuery(
    { id: deploymentId },
    {
      enabled: open,
      refetchInterval: active ? 2000 : false,
    }
  );

  useEffect(() => {
    if (history?.length) {
      applyEntries(setLines, history);
    }
  }, [history]);

  useEffect(() => {
    if (!open) return;

    setWsError(null);
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(
      `${protocol}//${window.location.host}/api/logs?deploymentId=${encodeURIComponent(deploymentId)}`
    );

    ws.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data as string) as
          | { type: "history"; entries: { line: string }[] }
          | { type: "line"; line: string };

        if (data.type === "history") {
          applyEntries(setLines, data.entries);
        } else if (data.type === "line") {
          setLines((prev) => [...prev.slice(-499), data.line]);
        }
      } catch {
        setLines((prev) => [...prev.slice(-499), String(ev.data)]);
      }
    };

    ws.onerror = () => {
      setWsError("WebSocket failed — showing logs via polling.");
    };

    return () => ws.close();
  }, [deploymentId, open]);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    panel.scrollTop = panel.scrollHeight;
  }, [lines]);

  if (!open) return null;

  return (
    <div ref={panelRef} className="log-panel" role="log">
      {wsError && (
        <div style={{ color: "var(--warning)", marginBottom: "0.5rem" }}>
          {wsError}
        </div>
      )}
      {lines.length === 0 ? (
        <span style={{ color: "var(--muted)" }}>
          {active
            ? "Waiting for logs…"
            : "No logs yet. Redeploy to stream output."}
        </span>
      ) : (
        lines.map((l, i) => <div key={`${i}-${l.slice(0, 20)}`}>{l}</div>)
      )}
    </div>
  );
}
