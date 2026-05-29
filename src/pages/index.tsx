import { useState } from "react";
import { useRouter } from "next/router";
import { DeployForm } from "@/components/DeployForm";
import { DeployList } from "@/components/DeployList";
import { Modal } from "@/components/Modal";
import { SessionGate } from "@/components/SessionGate";
import { StarterTemplates } from "@/components/StarterTemplates";
import { authClient } from "@/lib/auth-client";
import type { StarterTemplate } from "@/lib/templates";

export default function Home() {
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedTemplate, setSelectedTemplate] =
    useState<StarterTemplate | null>(null);
  const [focusDeploymentId, setFocusDeploymentId] = useState<string | null>(
    null
  );

  const openCreateModal = (template: StarterTemplate | null = null) => {
    setSelectedTemplate(template);
    setModalOpen(true);
  };

  const closeCreateModal = () => {
    setModalOpen(false);
    setSelectedTemplate(null);
  };

  const signOut = async () => {
    await authClient.signOut();
    void router.replace("/login");
  };

  return (
    <SessionGate>
      <main className="container">
        <header className="page-header">
          <div>
            <h1>Mini-Dokploy</h1>
            <p className="subtitle">
              Deploy Git repos as Docker Swarm services behind Traefik on{" "}
              <code>*.127.0.0.1.sslip.io</code>
            </p>
          </div>
          <div className="user-menu">
            <span className="user-email">{session?.user.email}</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void signOut()}
            >
              Sign out
            </button>
          </div>
        </header>

        <section className="deployments-section">
          <div className="deployments-toolbar">
            <h2>Deployments</h2>
          </div>

          <StarterTemplates
            onCreateClick={() => openCreateModal()}
            onSelectTemplate={(t) => openCreateModal(t)}
          />

          <DeployList
            focusDeploymentId={focusDeploymentId}
            onFocusDone={() => setFocusDeploymentId(null)}
            onCreateClick={() => openCreateModal()}
          />
        </section>

        <Modal
          open={modalOpen}
          onClose={closeCreateModal}
          title={
            selectedTemplate
              ? `New deployment · ${selectedTemplate.name}`
              : "New deployment"
          }
        >
          <DeployForm
            key={selectedTemplate?.id ?? "blank"}
            initialTemplate={selectedTemplate}
            onClose={closeCreateModal}
            onDeployed={(id) => {
              setFocusDeploymentId(id);
              closeCreateModal();
            }}
          />
        </Modal>
      </main>
    </SessionGate>
  );
}
