// Local-only: exposes the Docker PostgREST (port 3001) under Supabase's /rest/v1 prefix on port 3002,
// so the dashboard can be exercised without a hosted project.
import http from "node:http";

http.createServer((req, res) => {
  const cors = {
    "Access-Control-Allow-Origin": req.headers.origin || "*",
    "Access-Control-Allow-Headers": "apikey, authorization, content-type",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  };
  if (req.method === "OPTIONS") {
    res.writeHead(204, cors).end();
    return;
  }
  const headers = { "content-type": req.headers["content-type"] || "application/json" };
  if (req.headers.authorization) headers.authorization = req.headers.authorization;
  const up = http.request(
    { host: "127.0.0.1", port: 3001, method: req.method, path: req.url.replace(/^\/rest\/v1/, ""), headers },
    (r) => {
      res.writeHead(r.statusCode, { ...cors, "content-type": r.headers["content-type"] || "application/json" });
      r.pipe(res);
    },
  );
  req.pipe(up);
}).listen(3002, "127.0.0.1", () => console.log("proxy on http://127.0.0.1:3002"));
