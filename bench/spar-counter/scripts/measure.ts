import { readdirSync, readFileSync } from "node:fs"
import { chromium } from "playwright"

const root = new URL("..", import.meta.url).pathname
const dist = `${root}dist/`
const runs = Number(process.env.RUNS ?? 10)
const env = { ...process.env, QT_QPA_PLATFORM: "offscreen", SPAR_QT_SHIM: `${dist}libqtshim.so` }

type Memory = { readonly rss: number; readonly pss: number; readonly private: number }

type Sample = Memory & { readonly startup: number; readonly said: string }

const kb = (text: string, field: string): number =>
  Number(new RegExp(`^${field}:\\s+(\\d+)`, "m").exec(text)?.[1] ?? 0)

const memoryOf = (pids: ReadonlyArray<number>): Memory =>
  pids
    .map((pid) => {
      const text = readFileSync(`/proc/${pid}/smaps_rollup`, "utf8")
      return {
        rss: kb(text, "Rss"),
        pss: kb(text, "Pss"),
        private: kb(text, "Private_Clean") + kb(text, "Private_Dirty"),
      }
    })
    .reduce((a, b) => ({ rss: a.rss + b.rss, pss: a.pss + b.pss, private: a.private + b.private }), {
      rss: 0,
      pss: 0,
      private: 0,
    })

const parentOf = (pid: number): number =>
  Number(readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1]?.split(" ")[1] ?? 0)

const descendants = (pid: number): ReadonlyArray<number> => {
  const all = readdirSync("/proc").filter((name) => /^\d+$/.test(name)).map(Number)
  const parents = new Map(all.flatMap((each) => {
    try {
      return [[each, parentOf(each)] as const]
    } catch {
      return []
    }
  }))
  const under = (id: number): ReadonlyArray<number> =>
    [...parents].filter(([, parent]) => parent === id).flatMap(([child]) => [child, ...under(child)])
  return under(pid)
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const until = async (stream: ReadableStream<Uint8Array>, marker: string): Promise<string> => {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  const step = async (seen: string): Promise<string> => {
    const line = seen.split("\n").find((each) => each.startsWith(marker))
    if (line !== undefined && seen.endsWith("\n")) return line
    const { value, done } = await reader.read()
    if (done) throw new Error(`exited before ${marker} ${seen}`)
    return step(seen + decoder.decode(value))
  }
  const said = await step("")
  reader.releaseLock()
  return said
}

const processSample = async (command: ReadonlyArray<string>, marker: string): Promise<Sample> => {
  const started = performance.now()
  const child = Bun.spawn([...command], { env, cwd: dist, stdout: "pipe", stderr: "pipe" })
  const said = await until(child.stdout, marker).catch(async (error) => {
    const why = await new Response(child.stderr).text()
    throw new Error(`${command.join(" ")} exit ${await child.exited}: ${String(error)} ${why.slice(0, 600)}`)
  })
  const startup = performance.now() - started
  await pause(1000)
  const memory = memoryOf([child.pid, ...descendants(child.pid)])
  child.kill()
  await child.exited
  return { startup, said, ...memory }
}

const server = Bun.serve({
  port: 0,
  fetch: (request) => {
    const path = new URL(request.url).pathname
    return new Response(Bun.file(`${dist}web${path === "/" ? "/index.html" : path}`))
  },
})

const browserSample = async (): Promise<Sample & { readonly page: number; readonly heap: number }> => {
  const started = performance.now()
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()
  const navigated = performance.now()
  await page.goto(`http://localhost:${server.port}/`)
  await page.getByRole("button", { name: "Add one" }).waitFor()
  const drawn = performance.now()
  await pause(1000)
  const session = await page.context().newCDPSession(page)
  await session.send("Performance.enable")
  const { metrics } = await session.send("Performance.getMetrics")
  const heap = (metrics.find((metric) => metric.name === "JSHeapUsedSize")?.value ?? 0) / 1024
  const memory = memoryOf(descendants(process.pid))
  await browser.close()
  return { startup: drawn - started, said: "", page: drawn - navigated, heap, ...memory }
}

const median = (values: ReadonlyArray<number>): number => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

const repeat = async <A>(times: number, sample: () => Promise<A>): Promise<ReadonlyArray<A>> =>
  Array.from({ length: times }).reduce<Promise<ReadonlyArray<A>>>(
    async (done) => [...(await done), await sample()],
    Promise.resolve([]),
  )

const summary = (samples: ReadonlyArray<Sample>) => ({
  startupMs: Math.round(median(samples.map((sample) => sample.startup))),
  rssMb: Number((median(samples.map((sample) => sample.rss)) / 1024).toFixed(1)),
  pssMb: Number((median(samples.map((sample) => sample.pss)) / 1024).toFixed(1)),
  privateMb: Number((median(samples.map((sample) => sample.private)) / 1024).toFixed(1)),
  said: samples[0]?.said ?? "",
})

const node = ["node", "--experimental-ffi", "--no-warnings", `${dist}main-node.js`]

const variants: ReadonlyArray<readonly [string, ReadonlyArray<string>, string, number]> = [
  ["porffor-qt-floor", [`${dist}qt-floor`], "drawn:", runs],
  ["porffor-spar", [`${dist}counter`], "drawn:", runs],
  ["bun-compiled-spar", [`${dist}counter-bun`], "drawn:", runs],
  ["node-spar", node, "drawn:", runs],
  ["porffor-spar-10k-clicks", [`${dist}counter`, "--stress"], "stressed:", 3],
  ["bun-compiled-spar-10k-clicks", [`${dist}counter-bun`, "--stress"], "stressed:", 3],
  ["node-spar-10k-clicks", [...node, "--stress"], "stressed:", 3],
]

const measured = await variants.reduce<Promise<Record<string, unknown>>>(
  async (done, [name, command, marker, times]) => ({
    ...(await done),
    [name]: summary(await repeat(times, () => processSample(command, marker))),
  }),
  Promise.resolve({}),
)

const browserRuns = await repeat(runs, browserSample)
const sizes = Object.fromEntries(
  ["counter", "counter-bun", "libqtshim.so", "qt-floor", "main-node.js", "web/main-browser.js"].map((file) => [
    file,
    Bun.file(`${dist}${file}`).size,
  ]),
)
const gzipped = Bun.gzipSync(await Bun.file(`${dist}web/main-browser.js`).arrayBuffer()).length

console.log(
  JSON.stringify(
    {
      runs,
      ...measured,
      "chromium-headless-spar": {
        ...summary(browserRuns),
        pageMs: Math.round(median(browserRuns.map((sample) => sample.page))),
        jsHeapMb: Number((median(browserRuns.map((sample) => sample.heap)) / 1024).toFixed(1)),
      },
      sizes,
      browserBundleGzip: gzipped,
    },
    null,
    2,
  ),
)
server.stop()
process.exit(0)
