import { useRouter } from "next/router";
import { useEffect } from "react";
import { authClient } from "@/lib/auth-client";

export function SessionGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();

  useEffect(() => {
    if (!isPending && !session) {
      void router.replace("/login");
    }
  }, [isPending, session, router]);

  if (isPending) {
    return <p className="table-empty">Loading session…</p>;
  }

  if (!session) {
    return null;
  }

  return <>{children}</>;
}
