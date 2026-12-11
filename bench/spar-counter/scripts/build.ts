import { sparJsx } from "spar/transform/bun"

const root = new URL("..", import.meta.url).pathname
const shared = {
  minify: { syntax: true, whitespace: true },
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [sparJsx],
} as const

const builds = [
  Bun.build({ ...shared, entrypoints: [`${root}src/main-node.ts`], outdir: `${root}dist`, target: "node", format: "esm", external: ["node:ffi"] }),
  Bun.build({ ...shared, entrypoints: [`${root}src/main-browser.ts`], outdir: `${root}dist/web`, target: "browser", format: "esm", minify: true }),
  Bun.build({ ...shared, entrypoints: [`${root}src/main-bun.ts`], outdir: `${root}dist`, target: "bun", compile: { outfile: `${root}dist/counter-bun` } }),
]

const results = await Promise.all(builds)
const failed = results.filter((result) => !result.success)
if (failed.length > 0) {
  console.error(failed.flatMap((result) => result.logs.map(String)).join("\n"))
  process.exit(1)
}
await Bun.write(`${root}dist/web/index.html`, Bun.file(`${root}src/index.html`))
console.log(results.flatMap((result) => result.outputs.map((output) => `${output.path} ${output.size}`)).join("\n"))
