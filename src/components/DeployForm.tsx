import { useState } from "react";
import { trpc } from "@/utils/trpc";

function parseLabels(raw: string): Record<string, string> | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const out: Record<string, string> = {};
  for (const line of trimmed.split("\n")) {
    const l = line.trim();
    if (!l) continue;
    const eq = l.indexOf("=");
    if (eq === -1) throw new Error(`Invalid label line: ${l}`);
    out[l.slice(0, eq).trim()] = l.slice(eq + 1).trim();
  }
  return Object.keys(out).length ? out : undefined;
}

export function DeployForm() {
  const utils = trpc.useUtils();
  const create = trpc.deployments.create.useMutation({
    onSuccess: () => {
      void utils.deployments.list.invalidate();
      setGitUrl("");
      setDockerfilePath("Dockerfile");
      setPort(3000);
      setCustomLabels("");
    },
  });

  const [gitUrl, setGitUrl] = useState("");
  const [dockerfilePath, setDockerfilePath] = useState("Dockerfile");
  const [port, setPort] = useState(3000);
  const [customLabels, setCustomLabels] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      const labels = parseLabels(customLabels);
      create.mutate({
        gitUrl,
        dockerfilePath,
        port,
        customLabels: labels,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="card">
      <h2>New deployment</h2>
      <form className="form-grid" onSubmit={onSubmit}>
        <label>
          Git repo URL
          <input
            type="url"
            required
            placeholder="https://github.com/user/repo.git"
            value={gitUrl}
            onChange={(e) => setGitUrl(e.target.value)}
          />
        </label>
        <label>
          Dockerfile path (relative to repo root)
          <input
            type="text"
            required
            placeholder="Dockerfile"
            value={dockerfilePath}
            onChange={(e) => setDockerfilePath(e.target.value)}
          />
        </label>
        <label>
          Exposed port (container)
          <input
            type="number"
            required
            min={1}
            max={65535}
            value={port}
            onChange={(e) => setPort(Number(e.target.value))}
          />
        </label>
        <label>
          Custom Docker labels (optional, one per line: key=value)
          <textarea
            rows={3}
            placeholder="com.example.team=platform"
            value={customLabels}
            onChange={(e) => setCustomLabels(e.target.value)}
          />
          <span className="hint">
            Merged with Traefik labels Mini-Dokploy generates for routing.
          </span>
        </label>
        {(formError || create.error) && (
          <p className="error-text">
            {formError ?? create.error?.message}
          </p>
        )}
        <button
          type="submit"
          className="btn btn-primary"
          disabled={create.isPending}
        >
          {create.isPending ? "Creating…" : "Deploy"}
        </button>
      </form>
    </div>
  );
}
