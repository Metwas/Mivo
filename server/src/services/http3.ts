import { resolve, sep, join } from "node:path";

const DIST = resolve(import.meta.dir, "dist");

Bun.serve({
       port: Number(Bun.env.PORT ?? 3000),
       hostname: "0.0.0.0",
       tls: {
              key: Bun.file("./certs/key.pem"),
              cert: Bun.file("./certs/cert.pem"),
       },
       http3: true,

       async fetch(req) {
         const url = new URL(req.url);
         const pathname = decodeURIComponent(url.pathname);

         // API proxy goes here, before the static handler.
         if (pathname.startsWith("/api/")) {
           const origin = Bun.env.API_ORIGIN ?? "http://127.0.0.1:8787";
           const target = new URL(pathname + url.search, origin);

           return fetch(target, {
             method: req.method,
             headers: req.headers,
             body:
               req.method === "GET" || req.method === "HEAD"
                 ? undefined
                 : req.body,
             redirect: "manual",
           });
         }

         // Serve existing files from dist safely.
         const filePath = resolve(DIST, `.${pathname}`);

         if (
           filePath.startsWith(DIST + sep) &&
           (await Bun.file(filePath).exists())
         ) {
           return new Response(Bun.file(filePath));
         }

         // SolidJS client-side routes.
         if (
           req.method === "GET" &&
           req.headers.get("accept")?.includes("text/html")
         ) {
           return new Response(Bun.file(join(DIST, "index.html")), {
             headers: {
               "Content-Type": "text/html; charset=utf-8",
               "Cache-Control": "no-cache",
             },
           });
         }

         return new Response("Not Found", { status: 404 });
       },
     });
