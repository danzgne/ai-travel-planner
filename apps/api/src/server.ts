import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.ts";

const port = Number(process.env.PORT ?? 3000);
const webRoot = fileURLToPath(new URL("../../web/dist", import.meta.url));

createApp(undefined, { webRoot: existsSync(webRoot) ? webRoot : undefined }).listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});
