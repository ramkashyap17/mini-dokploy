import { useCallback, useEffect, useRef, useState } from "react";
import type { StarterTemplate } from "@/lib/templates";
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

export function DeployForm({
  onDeployed,
  onClose,
  initialTemplate,
}: {
  onDeployed?: (deploymentId: string) => void;
  onClose?: () => void;
  initialTemplate?: StarterTemplate | null;
}) {
  const utils = trpc.useUtils();
  const create = trpc.deployments.create.useMutation({
    onSuccess: async (data) => {
      await utils.deployments.list.invalidate();
      resetForm();
      onDeployed?.(data.id);
    },
  });

  const validateRepo = trpc.deployments.validateRepo.useMutation();
  const inspectDockerfile = trpc.deployments.inspectDockerfile.useMutation();

  const [gitUrl, setGitUrl] = useState("");
  const [normalizedGitUrl, setNormalizedGitUrl] = useState("");
  const [dockerfilePath, setDockerfilePath] = useState("Dockerfile");
  const [port, setPort] = useState<number | "">("");
  const [customLabels, setCustomLabels] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const [gitValid, setGitValid] = useState(false);
  const [gitError, setGitError] = useState<string | null>(null);
  const [dockerfileValid, setDockerfileValid] = useState(false);
  const [dockerfileWarning, setDockerfileWarning] = useState<string | null>(
    null
  );
  const [dockerfileError, setDockerfileError] = useState<string | null>(null);
  const [availableDockerfiles, setAvailableDockerfiles] = useState<string[]>(
    []
  );

  const isChecking =
    validateRepo.isPending || inspectDockerfile.isPending;

  const appliedTemplateId = useRef<string | null>(null);

  useEffect(() => {
    if (!initialTemplate) {
      appliedTemplateId.current = null;
      return;
    }
    if (appliedTemplateId.current === initialTemplate.id) return;
    appliedTemplateId.current = initialTemplate.id;

    setGitUrl(initialTemplate.gitUrl);
    setDockerfilePath(initialTemplate.dockerfilePath);
    setPort(initialTemplate.port);
    setFormError(null);
    setGitError(null);
    setDockerfileError(null);
    setGitValid(false);
    setDockerfileValid(false);
    setDockerfileWarning("Loading template…");

    validateRepo.mutate(
      { gitUrl: initialTemplate.gitUrl },
      {
        onSuccess: (result) => {
          if (!result.valid) {
            setGitError(result.error);
            setDockerfileWarning(null);
            return;
          }
          setGitValid(true);
          setNormalizedGitUrl(result.normalizedUrl);
          setGitUrl(result.normalizedUrl);
          setAvailableDockerfiles(result.availableDockerfiles);
          setDockerfilePath(initialTemplate.dockerfilePath);

          inspectDockerfile.mutate(
            {
              gitUrl: result.normalizedUrl,
              dockerfilePath: initialTemplate.dockerfilePath,
            },
            {
              onSuccess: (df) => {
                if (!df.valid) {
                  setDockerfileError(df.error);
                  setDockerfileWarning(null);
                  return;
                }
                setDockerfileValid(true);
                setPort(initialTemplate.port);
                setDockerfileWarning(null);
              },
              onError: (err) => {
                setDockerfileError(err.message);
                setDockerfileWarning(null);
              },
            }
          );
        },
        onError: (err) => {
          setGitError(err.message);
          setDockerfileWarning(null);
        },
      }
    );
  }, [initialTemplate, validateRepo, inspectDockerfile]);

  const canDeploy =
    gitValid &&
    dockerfileValid &&
    typeof port === "number" &&
    port >= 1 &&
    port <= 65535 &&
    !isChecking &&
    !create.isPending;

  const resetForm = () => {
    setGitUrl("");
    setNormalizedGitUrl("");
    setDockerfilePath("Dockerfile");
    setPort("");
    setCustomLabels("");
    setFormError(null);
    setGitValid(false);
    setGitError(null);
    setDockerfileValid(false);
    setDockerfileWarning(null);
    setDockerfileError(null);
    setAvailableDockerfiles([]);
  };

  const runDockerfileInspect = useCallback(
    (repoUrl: string, dockerPath: string) => {
      setDockerfileValid(false);
      setDockerfileError(null);
      setDockerfileWarning(null);
      setPort("");

      if (!dockerPath.trim()) {
        setDockerfileWarning(
          "Enter a Dockerfile path (e.g. Dockerfile) and tab out to verify."
        );
        return;
      }

      inspectDockerfile.mutate(
        { gitUrl: repoUrl, dockerfilePath: dockerPath.trim() },
        {
          onSuccess: (result) => {
            if (!result.valid) {
              setDockerfileError(result.error);
              return;
            }
            setDockerfileValid(true);
            if (result.suggestedPort != null) {
              setPort(result.suggestedPort);
            }
            if (result.hasExpose) {
              setDockerfileWarning(null);
            } else if (result.suggestedPort != null && result.portHint) {
              setDockerfileWarning(
                `No EXPOSE — using port ${result.suggestedPort} (${result.portHint}). Change if your app listens elsewhere.`
              );
            } else if (result.suggestedPort == null) {
              setDockerfileWarning(
                "Could not find a container port (no EXPOSE, ENV PORT, or known CMD pattern). Enter the port your app listens on."
              );
            }
          },
          onError: (err) => {
            setDockerfileError(err.message);
          },
        }
      );
    },
    [inspectDockerfile]
  );

  const onGitUrlBlur = () => {
    const trimmed = gitUrl.trim();
    if (!trimmed) {
      setGitValid(false);
      setGitError(null);
      setNormalizedGitUrl("");
      setDockerfileValid(false);
      setDockerfileError(null);
      setDockerfileWarning("Enter a Git repository URL.");
      setPort("");
      return;
    }

    setGitError(null);
    setGitValid(false);
    setDockerfileValid(false);
    setDockerfileError(null);
    setDockerfileWarning(null);
    setPort("");

    validateRepo.mutate(
      { gitUrl: trimmed },
      {
        onSuccess: (result) => {
          if (!result.valid) {
            setGitError(result.error);
            setDockerfileWarning(
              "Fix the repository URL before configuring the Dockerfile."
            );
            return;
          }
          setGitValid(true);
          setNormalizedGitUrl(result.normalizedUrl);
          setGitUrl(result.normalizedUrl);
          setAvailableDockerfiles(result.availableDockerfiles);
          const chosen =
            (result.defaultDockerfile ?? dockerfilePath.trim()) || "Dockerfile";
          if (result.defaultDockerfile) {
            setDockerfilePath(result.defaultDockerfile);
          }
          runDockerfileInspect(result.normalizedUrl, chosen);
        },
        onError: (err) => {
          setGitError(err.message);
        },
      }
    );
  };

  const onDockerfileBlur = () => {
    if (!gitValid || !normalizedGitUrl) {
      setDockerfileWarning(
        "Enter a valid Git repository URL first (tab out of that field)."
      );
      return;
    }
    runDockerfileInspect(normalizedGitUrl, dockerfilePath);
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!canDeploy || typeof port !== "number") {
      setFormError("Complete repository and Dockerfile verification first.");
      return;
    }
    try {
      const labels = parseLabels(customLabels);
      create.mutate({
        gitUrl: normalizedGitUrl || gitUrl,
        dockerfilePath: dockerfilePath.trim(),
        port,
        customLabels: labels,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err));
    }
  };

  const deployBlockReason = !gitValid
    ? "Verify the Git repository URL (tab out of the field)."
    : !dockerfileValid
      ? "Verify the Dockerfile path exists in the repo (tab out of that field)."
      : typeof port !== "number"
        ? "Enter the exposed port (none was found in the Dockerfile)."
        : null;

  return (
    <form className="form-grid modal-form" onSubmit={onSubmit}>
        {initialTemplate && (
          <p className="template-form-banner">
            Template: <strong>{initialTemplate.name}</strong>
          </p>
        )}
        <label>
          Git repo URL
          <input
            type="text"
            required
            placeholder="https://github.com/user/repo.git"
            value={gitUrl}
            onChange={(e) => {
              setGitUrl(e.target.value);
              setGitValid(false);
              setGitError(null);
              setNormalizedGitUrl("");
              setDockerfileValid(false);
              setDockerfileError(null);
              setDockerfileWarning(null);
              setPort("");
            }}
            onBlur={onGitUrlBlur}
            aria-invalid={gitError ? true : undefined}
          />
          {validateRepo.isPending && (
            <span className="hint">Checking repository…</span>
          )}
          {gitError && <span className="error-text">{gitError}</span>}
          {gitValid && (
            <span className="hint" style={{ color: "var(--success)" }}>
              Repository OK.
            </span>
          )}
        </label>
        <label>
          Dockerfile path (relative to repo root)
          {availableDockerfiles.length > 1 ? (
            <select
              required
              value={dockerfilePath}
              onChange={(e) => {
                const next = e.target.value;
                setDockerfilePath(next);
                setDockerfileValid(false);
                setDockerfileError(null);
                setDockerfileWarning(null);
                setPort("");
                if (gitValid && normalizedGitUrl) {
                  runDockerfileInspect(normalizedGitUrl, next);
                }
              }}
              aria-invalid={dockerfileError ? true : undefined}
            >
              {availableDockerfiles.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              required
              placeholder="Dockerfile"
              value={dockerfilePath}
              onChange={(e) => {
                setDockerfilePath(e.target.value);
                setDockerfileValid(false);
                setDockerfileError(null);
                setDockerfileWarning(
                  gitValid
                    ? "Tab out to re-check this path in the repository."
                    : null
                );
                setPort("");
              }}
              onBlur={onDockerfileBlur}
              list={
                availableDockerfiles.length === 1
                  ? "dockerfile-options"
                  : undefined
              }
              aria-invalid={dockerfileError ? true : undefined}
            />
          )}
          {availableDockerfiles.length === 1 && (
            <datalist id="dockerfile-options">
              {availableDockerfiles.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          )}
          {availableDockerfiles.length > 1 && (
            <span className="hint">
              {availableDockerfiles.length} Dockerfiles found — pick one from the
              list.
            </span>
          )}
          {inspectDockerfile.isPending && (
            <span className="hint">Checking Dockerfile…</span>
          )}
          {dockerfileError && (
            <span className="error-text">{dockerfileError}</span>
          )}
          {dockerfileWarning && !dockerfileError && (
            <span className="hint" style={{ color: "var(--warning)" }}>
              {dockerfileWarning}
            </span>
          )}
          {dockerfileValid && !dockerfileWarning && !dockerfileError && (
            <span className="hint" style={{ color: "var(--success)" }}>
              Dockerfile found
              {typeof port === "number"
                ? ` · port ${port} ready`
                : " — enter exposed port below"}.
            </span>
          )}
        </label>
        <label>
          Exposed port (container)
          <input
            type="number"
            required
            min={1}
            max={65535}
            value={port}
            disabled={!dockerfileValid}
            onChange={(e) => {
              const v = e.target.valueAsNumber;
              setPort(Number.isFinite(v) ? v : "");
            }}
          />
          <span className="hint">
            Filled from <code>EXPOSE</code>, <code>ENV PORT</code>, or common CMD
            patterns when found; otherwise enter the port your app listens on.
          </span>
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
        {deployBlockReason && !isChecking && (
          <p className="hint" style={{ color: "var(--warning)" }}>
            {deployBlockReason}
          </p>
        )}
        {(formError || create.error) && (
          <p className="error-text">
            {formError ?? create.error?.message}
          </p>
        )}
        <div className="modal-actions">
          {onClose && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={create.isPending}
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!canDeploy}
          >
            {create.isPending ? "Creating…" : "Deploy"}
          </button>
        </div>
      </form>
  );
}
