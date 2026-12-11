const root = new URL("..", import.meta.url).pathname

const porf = (process.env.PORF ?? "porf").split(" ").filter(Boolean)
const flags = (process.env.PORF_FLAGS ?? "").split(" ").filter(Boolean)
const mode = process.env.PORF_MODE ?? "native"
const input = process.env.PORF_IN ?? "main-node.js"
const out = process.env.PORF_OUT ?? "counter"

await Bun.$`${porf} ${mode} -O2 ${flags} ${`${root}dist/${input}`} -o ${`${root}dist/${out}`}`
  .cwd(root)
  .env({ ...process.env, PKG_CONFIG_PATH: "/usr/lib/pkgconfig:/usr/share/pkgconfig" })
