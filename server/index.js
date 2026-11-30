import { loadConfig } from "./config.js";
import { createApp } from "./app.js";
try {
  const config = loadConfig();
  const { app } = await createApp(config);
  const server = app.listen(config.PORT, process.env.HOST || "127.0.0.1");
  server.on("listening", () =>
    console.log(
      `Smart Quote Bot (${config.APP_EDITION}): http://localhost:${config.PORT}`,
    ),
  );
  server.on("error", () => {
    console.error(
      "Could not start server. Check port availability and network permissions.",
    );
    process.exitCode = 1;
  });
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
