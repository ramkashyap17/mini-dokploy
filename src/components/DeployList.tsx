import { trpc } from "@/utils/trpc";
import { LogViewer } from "./LogViewer";

function statusClass(status: string) {
  if (status === "running") return "status status-running";
  if (status === "failed") return "status status-failed";
  return "status status-pending";
}

export function DeployList() {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.deployments.list.useQuery(undefined, {
    refetchInterval: (query) => {
      const rows = query.state.data;
      const active = rows?.some((r) =>
        ["pending", "building", "deploying"].includes(r.status)
      );
      return active ? 2000 : false;
    },
  });

  const redeploy = trpc.deployments.redeploy.useMutation({
    onSuccess: () => void utils.deployments.list.invalidate(),
  });
  const remove = trpc.deployments.remove.useMutation({
    onSuccess: () => void utils.deployments.list.invalidate(),
  });

  if (isLoading) return <p className="subtitle">Loading deployments…</p>;
  if (!data?.length) {
    return (
      <div className="card">
        <p className="subtitle" style={{ margin: 0 }}>
          No deployments yet. Create one above.
        </p>
      </div>
    );
  }

  return (
    <div className="card">
      <h2>Deployments</h2>
      <ul className="deploy-list">
        {data.map((d) => (
          <li key={d.id} className="deploy-item">
            <div className="deploy-header">
              <div>
                <strong>{d.slug}</strong>{" "}
                <span className={statusClass(d.status)}>{d.status}</span>
              </div>
              <div className="actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={
                    redeploy.isPending ||
                    ["building", "deploying", "pending"].includes(d.status)
                  }
                  onClick={() => redeploy.mutate({ id: d.id })}
                >
                  Redeploy
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={remove.isPending}
                  onClick={() => {
                    if (confirm(`Remove ${d.slug}?`)) {
                      remove.mutate({ id: d.id });
                    }
                  }}
                >
                  Remove
                </button>
              </div>
            </div>
            <div className="deploy-meta">
              <div>
                URL:{" "}
                {d.status === "running" ? (
                  <a href={d.url} target="_blank" rel="noreferrer">
                    {d.url}
                  </a>
                ) : (
                  <span>{d.subdomain}</span>
                )}
              </div>
              <div>Repo: {d.gitUrl}</div>
              <div>
                Dockerfile: {d.dockerfilePath} · port {d.port}
              </div>
              {d.errorMessage && (
                <p className="error-text">{d.errorMessage}</p>
              )}
            </div>
            <LogViewer deploymentId={d.id} />
          </li>
        ))}
      </ul>
    </div>
  );
}
