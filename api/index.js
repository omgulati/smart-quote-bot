// Vercel Function entry: runs the same Express app as `npm start`.
// Static files (the built React app) are served by Vercel's CDN from
// client/dist; vercel.json rewrites /api/*, /embed and /widget.js here.
import { loadConfig } from "../server/config.js";
import { createApp } from "../server/app.js";

let ready;
export default async function handler(req, res) {
  // Build the app once per function instance and reuse it across requests.
  ready ||= createApp(loadConfig()).then((r) => r.app);
  try {
    const app = await ready;
    return app(req, res);
  } catch (e) {
    ready = undefined; // let the next request retry a failed start
    console.error("Startup failed:", e.message);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Server is starting up or misconfigured. Try again shortly." }));
  }
}
