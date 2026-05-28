import { DeployForm } from "@/components/DeployForm";
import { DeployList } from "@/components/DeployList";

export default function Home() {
  return (
    <main className="container">
      <h1>Mini-Dokploy</h1>
      <p className="subtitle">
        Deploy Git repos as Docker Swarm services behind Traefik on{" "}
        <code>*.127.0.0.1.sslip.io</code>
      </p>
      <DeployForm />
      <DeployList />
    </main>
  );
}
