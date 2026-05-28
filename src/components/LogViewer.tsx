import { useEffect, useRef, useState } from "react";

export function LogViewer({ deploymentId }: { deploymentId: string }) {
  const [lines, setLines] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(
      `${protocol}//${window.location.host}/api/logs?deploymentId=${deploymentId}`
    );

    ws.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data as string) as { line: string };
        setLines((prev) => [...prev.slice(-500), data.line]);
      } catch {
        setLines((prev) => [...prev.slice(-500), String(ev.data)]);
      }
    };

    return () => ws.close();
  }, [deploymentId, open]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [lines]);

  return (
    <div>
      <button
        type="button"
        className="btn btn-secondary"
        onClick={() => setOpen((o) => !o)}
      >
        {open ? "Hide logs" : "Live logs"}
      </button>
      {open && (
        <div className="log-panel" role="log">
          {lines.length === 0 ? (
            <span style={{ color: "var(--muted)" }}>Waiting for logs…</span>
          ) : (
            lines.map((l, i) => <div key={`${i}-${l.slice(0, 20)}`}>{l}</div>)
          )}
          <div ref={bottomRef} />
        </div>
      )}
    </div>
  );
}
