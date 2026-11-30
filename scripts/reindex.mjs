import { loadConfig } from "../server/config.js";
import { createApp } from "../server/app.js";
const { retriever } = await createApp(loadConfig());
await retriever.refresh(true);
console.log(retriever.status());
