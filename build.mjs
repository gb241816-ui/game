import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const root = process.cwd();
const dist = join(root, "dist");

const publicFiles = [
  "index.html",
  "css/main.css",
  "js/game.js",
  "assets/concepts/players.png",
  "assets/concepts/monsters.png",
  "assets/concepts/bosses.png",
  "assets/concepts/iron-tomb.png"
];

await rm(dist, { recursive: true, force: true });

for (const relativePath of publicFiles) {
  const outputPath = join(dist, "public", relativePath);
  await mkdir(dirname(outputPath), { recursive: true });
  await copyFile(join(root, relativePath), outputPath);
}

await mkdir(join(dist, "server"), { recursive: true });
await mkdir(join(dist, ".openai"), { recursive: true });
await copyFile(
  join(root, ".openai", "hosting.json"),
  join(dist, ".openai", "hosting.json")
);

const workerSource = `
export default {
  async fetch(request, env) {
    if (env.ASSETS && typeof env.ASSETS.fetch === "function") {
      return env.ASSETS.fetch(request);
    }
    return new Response("Static asset binding is unavailable.", {
      status: 500,
      headers: { "content-type": "text/plain; charset=utf-8" }
    });
  }
};
`;

await writeFile(join(dist, "server", "index.js"), workerSource.trimStart(), "utf8");

console.log(\`Prepared \${publicFiles.length} public files and the Worker entrypoint.\`);
