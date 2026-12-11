import { decodeOrders, ordersJson, revenue } from "./orders.ts"

const count = 100_000
const rounds = 50

const orders = decodeOrders(JSON.parse(ordersJson(count)))

const timed = (): { readonly ms: number; readonly total: number } => {
  const started = performance.now()
  const total = Array.from({ length: rounds }, () => revenue(orders)).reduce((a, b) => a + b, 0)
  return { ms: performance.now() - started, total }
}

const runs = Array.from({ length: 7 }, timed)
const best = Math.min(...runs.map((run) => run.ms))

console.log(`orders=${count} rounds=${rounds} total=${runs[0].total} best=${best.toFixed(2)}ms perOrder=${((best * 1e6) / (count * rounds)).toFixed(2)}ns`)
