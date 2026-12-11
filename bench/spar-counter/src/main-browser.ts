import { Effect, Layer } from "effect"
import { App, State } from "spar"
import { Counter } from "../../demo/src/counter/Counter.tsx"
import { CounterStore } from "../../demo/src/counter/CounterStore.ts"

const program = Effect.gen(function* () {
  const target = yield* Effect.fromNullishOr(document.getElementById("root"))
  const store = yield* Layer.build(CounterStore.layer.pipe(Layer.provideMerge(State.layer)))
  return yield* App.mount(Counter, { target, layer: Layer.succeedContext(store) })
})

Effect.runFork(Effect.scoped(program))
