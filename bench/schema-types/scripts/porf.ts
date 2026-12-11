import { mkdir } from "node:fs/promises"

const root = new URL("..", import.meta.url).pathname
const compiler = new URL("../../../runtime/index.js", import.meta.url).pathname

const [entry = "bench", variant = "plain"] = Bun.argv.slice(2)

const flags: Record<string, ReadonlyArray<string>> = {
  plain: ["--no-opt-types"],
  stock: [],
  effect: ["--no-opt-types", `--type-hints=${root}dist/${entry}.hints.json`],
}

await mkdir(`${root}dist`, { recursive: true })

await Bun.$`node --experimental-import-text --disable-warning=ExperimentalWarning ${compiler} native -O2 ${flags[variant]} ${`${root}src/${entry}.ts`} -o ${`${root}dist/${entry}-${variant}`}`.cwd(root)
