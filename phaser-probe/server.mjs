import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const probeDirectory = new URL(".", import.meta.url);
const files = new Map([
  ["/", [new URL("index.html", probeDirectory), "text/html; charset=utf-8"]],
  ["/styles.css", [new URL("styles.css", probeDirectory), "text/css; charset=utf-8"]],
  ["/main.js", [new URL("main.js", probeDirectory), "text/javascript; charset=utf-8"]],
  ["/simulation.js", [new URL("simulation.js", probeDirectory), "text/javascript; charset=utf-8"]],
  ["/src/runtime/fixed-step.js", [new URL("../src/runtime/fixed-step.js", probeDirectory), "text/javascript; charset=utf-8"]],
  [
    "/phaser.js",
    [new URL("../node_modules/phaser/dist/phaser.js", probeDirectory), "text/javascript; charset=utf-8"],
  ],
]);

const requestedPort = Number(process.env.PORT ?? 4180);
if (!Number.isInteger(requestedPort) || requestedPort < 0 || requestedPort > 65535) {
  throw new RangeError("PORT must be an integer between 0 and 65535");
}

const server = createServer(async (request, response) => {
  const requestUrl = new URL(request.url ?? "/", "http://127.0.0.1");
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" });
    response.end();
    return;
  }

  const file = files.get(requestUrl.pathname);
  if (!file) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }

  try {
    const body = await readFile(fileURLToPath(file[0]));
    response.writeHead(200, {
      "Cache-Control": "no-store",
      "Content-Length": body.byteLength,
      "Content-Type": file[1],
      "X-Content-Type-Options": "nosniff",
    });
    response.end(request.method === "HEAD" ? undefined : body);
  } catch (error) {
    response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    response.end(`Unable to serve probe file: ${error.message}`);
  }
});

server.listen(requestedPort, "127.0.0.1", () => {
  const { port } = server.address();
  console.log(`Phaser probe available at http://127.0.0.1:${port}/`);
  console.log(`PHASER_PROBE_PORT=${port}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
