import { Effect, Layer } from "effect"
import { App, State } from "spar"
import { Renderer } from "spar/render"
import { Counter } from "../../demo/src/counter/Counter.tsx"
import { CounterStore } from "../../demo/src/counter/CounterStore.ts"
import { install } from "./qtdom.ts"
import type { Qt } from "./qtdom.ts"

const drainClicks = (qt: Qt, clicked: (id: number) => void): void => {
  const id = qt.nextClick()
  if (id === 0) return
  clicked(id)
  drainClicks(qt, clicked)
}

const scripted = (qt: Qt, page: ReturnType<typeof install>["page"]) => {
  const steps = [
    () => qt.click(page.buttonNamed("Add one")),
    () => qt.click(page.buttonNamed("Add one")),
    () => qt.click(page.buttonNamed("Add one")),
    () => console.log(`after 3 clicks: ${page.drawnText().join(" | ")}`),
    () => process.env.SPAR_GRAB && page.grab(process.env.SPAR_GRAB),
    () => qt.click(page.buttonNamed("Reset")),
    () => console.log(`after reset: ${page.drawnText().join(" | ")}`),
    () => process.exit(0),
  ]
  steps.forEach((step, index) => setTimeout(step, 60 * (index + 1)))
}

const stressed = (qt: Qt, page: ReturnType<typeof install>["page"], total: number) => {
  const started = performance.now()
  const button = page.buttonNamed("Add one")
  const batch = (left: number): void => {
    if (left === 0) return settle()
    Array.from({ length: Math.min(500, left) }).forEach(() => qt.click(button))
    drainClicks(qt, (id) => page.clicked(id))
    setTimeout(() => batch(left - Math.min(500, left)), 0)
  }
  const settle = (): void => {
    if (!page.drawnText().includes(`Count ${total}, doubled ${total * 2}`)) return void setTimeout(settle, 5)
    console.log(`stressed: ${Math.round(performance.now() - started)}ms ${page.drawnText().join(" | ")}`)
    process.exit(0)
  }
  batch(total)
}

export const run = (qt: Qt) => {
  qt.init()
  const { page, target, overlays } = install(qt)
  const script = process.argv.includes("--script")
  const once = { drawn: false }

  page.whenDrawn(() => {
    if (once.drawn) return
    once.drawn = true
    console.log(`drawn: ${page.drawnText().join(" | ")}`)
    if (script) scripted(qt, page)
    if (process.argv.includes("--stress")) stressed(qt, page, Number(process.env.SPAR_CLICKS ?? 10000))
  })

  setInterval(() => {
    qt.pump()
    drainClicks(qt, (id) => page.clicked(id))
    if (once.drawn && !script && qt.open() === 0) process.exit(0)
  }, 16)

  const program = Effect.gen(function* () {
    const store = yield* Layer.build(CounterStore.layer.pipe(Layer.provideMerge(State.layer)))
    return yield* App.mount(Counter, {
      layer: Layer.merge(Layer.succeedContext(store), Renderer.into(target as never, overlays as never)),
    })
  })

  Effect.runFork(Effect.scoped(program))
}
