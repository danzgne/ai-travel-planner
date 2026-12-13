import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.ts";
import { loadDataset } from "./data/dataset.ts";

const dataDir = fileURLToPath(new URL("../../../data", import.meta.url));
const data = await loadDataset(dataDir);
const port = Number(process.env.PORT ?? 3000);
const webRoot = fileURLToPath(new URL("../../web/dist", import.meta.url));

createApp(undefined, {
  webRoot: existsSync(webRoot) ? webRoot : undefined,
  data,
}).listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});
