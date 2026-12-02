// 让 Node 能像 Cloudflare 打包器一样直接 import JSON（不写 with { type: "json" }）
export async function load(url, context, nextLoad) {
  if (url.endsWith(".json")) {
    const { readFile } = await import("node:fs/promises");
    const src = await readFile(new URL(url), "utf8");
    return { format: "module", source: `export default ${src};`, shortCircuit: true };
  }
  return nextLoad(url, context);
}
