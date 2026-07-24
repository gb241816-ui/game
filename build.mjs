import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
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

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png"
};
const embeddedAssets = {};

for (const relativePath of publicFiles) {
  const extension = relativePath.slice(relativePath.lastIndexOf("."));
  const body = await readFile(join(root, relativePath));
  embeddedAssets[`/${relativePath.replaceAll("\\", "/")}`] = {
    contentType: mimeTypes[extension] ?? "application/octet-stream",
    base64: body.toString("base64")
  };
}

const workerSource = `
const EMBEDDED_ASSETS = ${JSON.stringify(embeddedAssets)};

function decodeBase64(value) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
    const asset = EMBEDDED_ASSETS[pathname];

    if (!asset) {
      return new Response("Not found.", {
        status: 404,
        headers: { "content-type": "text/plain; charset=utf-8" }
      });
    }

    return new Response(decodeBase64(asset.base64), {
      headers: {
        "content-type": asset.contentType,
        "cache-control": pathname === "/index.html"
          ? "no-cache"
          : "public, max-age=3600"
      }
    });
  }
};
`;

await writeFile(join(dist, "server", "index.js"), workerSource.trimStart(), "utf8");

console.log(`Prepared ${publicFiles.length} public files and the Worker entrypoint.`);
