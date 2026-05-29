import { createServer } from "http";
import { parse } from "url";
import next from "next";
import { attachLogWebSocket } from "./src/server/ws";

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOSTNAME ?? "0.0.0.0";
const port = Number(process.env.PORT ?? 3000);

async function migrate() {
  const { migrate: runMigrate } = await import("./src/server/db/migrate");
  await runMigrate();
}

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

void migrate().then(() =>
  app.prepare().then(() => {
    const server = createServer((req, res) => {
      const parsedUrl = parse(req.url!, true);
      void handle(req, res, parsedUrl);
    });

    attachLogWebSocket(server);

    server.listen(port, hostname, () => {
      console.log(`Mini-Dokploy ready on http://${hostname}:${port}`);
    });
  })
);
