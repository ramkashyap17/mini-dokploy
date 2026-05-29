import { Fragment, useEffect, useRef, useState } from "react";
import { trpc } from "@/utils/trpc";
import { LogViewer } from "./LogViewer";

const PAGE_SIZE = 20;

const ACTIVE_STATUSES = ["pending", "building", "deploying"] as const;

function isActiveStatus(status: string) {
  return (ACTIVE_STATUSES as readonly string[]).includes(status);
}

function statusClass(status: string) {
  if (status === "running") return "status status-running";
  if (status === "stopped") return "status status-stopped";
  if (status === "failed") return "status status-failed";
  return "status status-pending";
}

function dockerfileSourceLink(gitUrl: string, dockerfilePath: string): string {
  const path = dockerfilePath.replace(/^\//, "");
  const ghHttps = gitUrl.match(
    /^https?:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i
  );
  if (ghHttps) {
    return `https://github.com/${ghHttps[1]}/blob/HEAD/${path}`;
  }
  const ghSsh = gitUrl.match(/^git@github\.com:([\w.-]+\/[\w.-]+?)(?:\.git)?$/i);
  if (ghSsh) {
    return `https://github.com/${ghSsh[1]}/blob/HEAD/${path}`;
  }
  const glHttps = gitUrl.match(
    /^https?:\/\/gitlab\.com\/([\w./-]+?)(?:\.git)?\/?$/i
  );
  if (glHttps) {
    return `https://gitlab.com/${glHttps[1]}/-/blob/HEAD/${path}`;
  }
  const base = gitUrl.replace(/\.git$/, "").replace(/\/$/, "");
  return `${base}/blob/HEAD/${path}`;
}

function dockerfileLinkLabel(gitUrl: string, dockerfilePath: string): string {
  const path = dockerfilePath.replace(/^\//, "");
  const repo = gitUrl
    .replace(/\.git$/, "")
    .replace(/^git@github\.com:/, "https://github.com/")
    .replace(/^https?:\/\//, "");
  return `${repo} · ${path}`;
}

function IconLogs() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 6h16M4 10h16M4 14h10M4 18h8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconPlay() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M8 5v14l11-7L8 5z" fill="currentColor" />
    </svg>
  );
}

function IconStop() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="6" y="6" width="12" height="12" rx="1" fill="currentColor" />
    </svg>
  );
}

function IconRedeploy() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M21 12a9 9 0 1 1-2.64-6.36"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M21 3v6h-6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconRemove() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconEmptyDeployments() {
  return (
    <svg
      className="deployments-empty-icon"
      viewBox="0 0 96 96"
      fill="none"
      aria-hidden
    >
      <rect
        x="14"
        y="28"
        width="68"
        height="48"
        rx="6"
        stroke="currentColor"
        strokeWidth="3"
        strokeDasharray="8 6"
      />
      <path
        d="M30 44h36M30 56h24"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.5"
      />
      <circle cx="72" cy="24" r="14" stroke="currentColor" strokeWidth="3" />
      <path
        d="M66 24h12M72 18v12"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function DeployList({
  focusDeploymentId,
  onFocusDone,
  onCreateClick,
}: {
  focusDeploymentId?: string | null;
  onFocusDone?: () => void;
  onCreateClick?: () => void;
}) {
  const utils = trpc.useUtils();
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [manualExpandedId, setManualExpandedId] = useState<string | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const { data, isLoading } = trpc.deployments.list.useQuery(undefined, {
    refetchInterval: (query) => {
      const rows = query.state.data;
      const active = rows?.some((r) => isActiveStatus(r.status));
      return active ? 2000 : false;
    },
  });

  const redeploy = trpc.deployments.redeploy.useMutation({
    onSuccess: () => void utils.deployments.list.invalidate(),
  });
  const remove = trpc.deployments.remove.useMutation({
    onSuccess: () => void utils.deployments.list.invalidate(),
  });
  const stop = trpc.deployments.stop.useMutation({
    onSuccess: () => void utils.deployments.list.invalidate(),
  });
  const start = trpc.deployments.start.useMutation({
    onSuccess: () => void utils.deployments.list.invalidate(),
  });

  const activeDeploymentId =
    data?.find((d) => isActiveStatus(d.status))?.id ?? null;
  const expandedLogsId = activeDeploymentId ?? manualExpandedId;

  const toggleLogs = (id: string) => {
    if (activeDeploymentId && id !== activeDeploymentId) return;
    setManualExpandedId((prev) => (prev === id ? null : id));
  };

  const actionBusy =
    redeploy.isPending ||
    remove.isPending ||
    stop.isPending ||
    start.isPending;

  useEffect(() => {
    if (focusDeploymentId) {
      setManualExpandedId(focusDeploymentId);
    }
  }, [focusDeploymentId]);

  useEffect(() => {
    if (!manualExpandedId || !data?.length) return;
    if (!data.some((d) => d.id === manualExpandedId)) {
      setManualExpandedId(null);
    }
  }, [data, manualExpandedId]);

  useEffect(() => {
    if (!focusDeploymentId || !data?.some((d) => d.id === focusDeploymentId)) {
      return;
    }

    const idx = data.findIndex((d) => d.id === focusDeploymentId);
    if (idx >= 0 && idx >= visibleCount) {
      setVisibleCount(Math.ceil((idx + 1) / PAGE_SIZE) * PAGE_SIZE);
    }

    const frame = requestAnimationFrame(() => {
      const el = document.getElementById(`deployment-${focusDeploymentId}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.classList.add("deploy-row-focus");
      window.setTimeout(() => el?.classList.remove("deploy-row-focus"), 2000);
      onFocusDone?.();
    });

    return () => cancelAnimationFrame(frame);
  }, [focusDeploymentId, data, onFocusDone, visibleCount]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !data?.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((n) => Math.min(n + PAGE_SIZE, data.length));
        }
      },
      { rootMargin: "120px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [data?.length, visibleCount]);

  if (isLoading) {
    return <p className="table-empty">Loading deployments…</p>;
  }

  if (!data?.length) {
    return (
      <div className="deployments-empty" role="status">
        <IconEmptyDeployments />
        <p className="deployments-empty-title">No deployments yet</p>
        <p className="deployments-empty-desc">
          Deploy a Git repository as a Docker Swarm service behind Traefik.
        </p>
        {onCreateClick && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={onCreateClick}
          >
            Create Deployment
          </button>
        )}
      </div>
    );
  }

  const visible = data.slice(0, visibleCount);
  const hasMore = visibleCount < data.length;

  return (
    <div className="deploy-table-wrap">
      <table className="deploy-table">
        <thead>
          <tr>
            <th>Deployment id</th>
            <th>Status</th>
            <th>Dockerfile</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((d) => {
            const logsOpen = expandedLogsId === d.id;
            const busy = isActiveStatus(d.status);
            const canStop = d.status === "running";
            const canStart = d.status === "stopped" && !!d.imageTag;

            return (
              <Fragment key={d.id}>
                <tr
                  id={`deployment-${d.id}`}
                  className={`deploy-row${logsOpen ? " deploy-row-expanded" : ""}`}
                >
                  <td className="cell-deployment-id">
                    <div className="deployment-id-stack">
                      <div className="deployment-id-line">
                        <span className="deployment-slug">{d.slug}</span>
                        <span className="deployment-port">:{d.port}</span>
                      </div>
                      {d.status === "running" ? (
                        <a
                          className="deployment-url"
                          href={d.url}
                          target="_blank"
                          rel="noreferrer"
                          title={d.url}
                        >
                          {d.url}
                        </a>
                      ) : (
                        <span className="deployment-url muted" title={d.subdomain}>
                          {d.subdomain}
                          {d.status === "deploying" && " (starting…)"}
                        </span>
                      )}
                    </div>
                  </td>
                  <td>
                    <span className={statusClass(d.status)}>{d.status}</span>
                  </td>
                  <td className="cell-dockerfile">
                    <a
                      href={dockerfileSourceLink(d.gitUrl, d.dockerfilePath)}
                      target="_blank"
                      rel="noreferrer"
                      title={dockerfileSourceLink(d.gitUrl, d.dockerfilePath)}
                    >
                      {dockerfileLinkLabel(d.gitUrl, d.dockerfilePath)}
                    </a>
                  </td>
                  <td className="cell-actions">
                    <div className="actions actions-compact">
                      <button
                        type="button"
                        className={`btn btn-round btn-secondary${logsOpen ? " btn-round-active" : ""}`}
                        aria-label={logsOpen ? "Hide logs" : "Live logs"}
                        title={logsOpen ? "Hide logs" : "Live logs"}
                        disabled={!!activeDeploymentId && activeDeploymentId !== d.id}
                        onClick={() => toggleLogs(d.id)}
                      >
                        <IconLogs />
                      </button>
                      {canStop && (
                        <button
                          type="button"
                          className="btn btn-round btn-secondary"
                          aria-label={`Stop ${d.slug}`}
                          title="Stop"
                          disabled={actionBusy}
                          onClick={() => stop.mutate({ id: d.id })}
                        >
                          <IconStop />
                        </button>
                      )}
                      {canStart && (
                        <button
                          type="button"
                          className="btn btn-round btn-secondary"
                          aria-label={`Start ${d.slug}`}
                          title="Start"
                          disabled={actionBusy}
                          onClick={() => start.mutate({ id: d.id })}
                        >
                          <IconPlay />
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-round btn-secondary"
                        aria-label={`Redeploy ${d.slug}`}
                        title="Redeploy"
                        disabled={actionBusy || busy}
                        onClick={() => redeploy.mutate({ id: d.id })}
                      >
                        <IconRedeploy />
                      </button>
                      <button
                        type="button"
                        className="btn btn-round btn-danger"
                        aria-label={`Remove ${d.slug}`}
                        title="Remove"
                        disabled={actionBusy}
                        onClick={() => {
                          if (confirm(`Remove ${d.slug}?`)) {
                            remove.mutate({ id: d.id });
                          }
                        }}
                      >
                        <IconRemove />
                      </button>
                    </div>
                  </td>
                </tr>
                {logsOpen && (
                  <tr className="deploy-detail-row">
                    <td colSpan={4}>
                      <div className="deploy-detail">
                        {d.errorMessage && (
                          <span className="error-text">{d.errorMessage}</span>
                        )}
                        <LogViewer
                          deploymentId={d.id}
                          open={logsOpen}
                          active={busy}
                        />
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {hasMore && (
        <div ref={sentinelRef} className="scroll-sentinel">
          Loading more…
        </div>
      )}
    </div>
  );
}
