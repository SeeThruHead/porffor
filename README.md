# Porffor with Schema type hints

This is a fork of [Porffor](https://github.com/CanadaHonk/porffor), the ahead-of-time JavaScript compiler, with one experiment on the `sk/schema-type-hints` branch: **let types that Effect Schema has checked make native code faster, without trusting anything else.**

Porffor compiles JavaScript and TypeScript to C, then to a native binary. Most of what slows it down on dynamic code is checking what type a value has before using it. An Effect Schema checks outside data once, when it is decoded. After that, a value of the decoded type really does have that type. So the compiler can skip its checks on those values, and only those.

![Unknown JSON goes through Schema.decode, which checks it once; values that came out of it take a trusted fast path](bench/images/1-idea.png)

## What it does

- **Schema-proven values get the trusted fast path.** A property read on them is one shape compare and a load instead of a call into the inline cache, and arithmetic on their number fields is plain floating-point math with no type checks.
- **Everything else stays guarded.** A site that TypeScript types as a number or an object, but that no Schema checked, gets one type-tag compare in front of the fast path and falls back to the normal generic code when the compare fails. A wrong guess costs a compare, never a wrong answer.
- **Casts into a Schema brand are not trusted.** If the program anywhere writes `x as Order` where `Order` is a Schema brand, that brand stops being trusted everywhere, so only `Schema.decode` can make one.

Two pieces do this:

1. **The compiler** (`compiler/codegen.js`) takes a hints file with `--type-hints=<file>`. Each fact says a site's type (a property read's receiver is an object, an operand is a number) and whether it is trusted or guarded.
2. **A checker pass** (`bench/schema-types/scripts/hints.ts`) uses the TypeScript compiler API to write that file. A value is proven when its type carries an Effect Schema brand, when it is a readonly field read of a proven value, or when it is arithmetic on proven numbers. Proven sites are trusted, other typed sites are guarded, and the rest get nothing.

![The code: order.qty * order.price is trusted because order came out of the Schema; sum is only typed by TypeScript, so it keeps its check](bench/images/2-code.png)

## The numbers

100,000 orders arrive as a JSON string, go through `JSON.parse` and `Schema.decodeUnknownSync`, then a `reduce` totals `qty * price` 50 times. Time per order, median of 5 runs, Linux x86-64:

| Build | Time per order |
| --- | --- |
| Porffor, plain (`--no-opt-types`) | 19.6 ns |
| Porffor, its own trust of TypeScript annotations (the default for `.ts`) | 20.5 ns |
| **Porffor with Schema type hints** | **12.8 ns** |
| Bun (a JIT), same source, for reference | 1.8 ns |

The Schema-guided build is 1.5x faster than plain Porffor, from types alone, with the program unchanged. Bun is still about 7x faster: what is left is one call per element through `Array.prototype.reduce` and a shape compare on each read, which a JIT inlines away.

![Bar chart of the table above](bench/images/3-numbers.png)

**Freezing does not help.** Making decoded values immutable with a deep `Object.freeze` makes Porffor about 2x slower (frozen objects lose their shape, so every read misses the inline cache) and Bun about 15x slower. So the build relies on Schema's readonly types and the cast rule for immutability, not on `Object.freeze`. Set `FREEZE=1` to see it.

## The lying cast

```ts
const forged = JSON.parse('[{"_tag":"Paid","qty":"3","price":2}]') as Orders
revenue(forged)
```

TypeScript accepts this, but `qty` is a string. The checker pass sees a cast into the `Order` brand and stops trusting it, so every read keeps its check, and the program prints `6`, the same as Bun. With the cast rule switched off (`TRUST_CASTS=1`), the trusted build reads the pointer to the string `"3"` as a number and prints `15437216`.

![The lying cast: with the rule it prints 6, if casts were trusted it prints garbage](bench/images/4-lie.png)

## Run it

You need Node 26, Bun, clang and libuv. If Porffor says pkg-config cannot find libuv, point `PKG_CONFIG_PATH` at the directory holding `libuv.pc`.

```sh
cd bench/schema-types
bun install

bun run hints bench            # writes dist/bench.hints.json, lists trusted and guarded sites
bun run porf bench plain       # dist/bench-plain
bun run porf bench effect      # dist/bench-effect, built with the hints
./dist/bench-plain
./dist/bench-effect
bun run bun                    # the same source under Bun

bun run hints lie              # reports the cast into the Schema brand
bun run porf lie effect
./dist/lie-effect              # honest=6 forged=6
```

## What is experimental

- **Profile-guided types are a work in progress.** `--type-record=<file>` instruments property reads and operators and writes the type seen at each site when the program exits; `--type-profile=<file>` turns that recording into guarded facts. On the Spar counter (below), a 1,000-click recording guarded 418 sites, and 10,000 clicks ran 4% faster (median of 7 alternating runs: 416 ms against 432 ms, so 41.6 µs a click against 43.2), for a binary 16 KB larger. Spar's click path is mostly framework code with generic types, which a profile can reach and Schema types cannot.
- **test262.** With no new flags the branch matches upstream on the full suite (53,404 tests); the differences between runs are Intl and Temporal tests that also flip between two upstream runs. With every eligible site guarded (`--type-guard-all`), about 1,000 more tests crash, mostly Temporal, but only when the test runner compiles with tcc. The crash is memory corruption that appears even when the guard's fast path is replaced by the slow path (`--type-guard-noop`), so it comes from the shape of the extra code under tcc rather than from a wrong fast path. The same C built with clang, AddressSanitizer included, runs clean. Rerunning the 1,781 tests that crashed under tcc with clang as the runner's compiler, upstream passes 1,780, and the guarded build (`--type-guard-all`) and the recording build (`--type-record`) pass 1,778 and 1,777. What they still fail is two tests that import their own file, which fail in this checkout even with upstream's compiler, and timeouts. The test262 runner gained `EXEC_TIMEOUT`, `DUMP_TEST` and `DUMP_C` for that investigation.
- **Sites are matched by source span**, so hints only apply when Porffor compiles the TypeScript directly (as the benchmark does). A bundled build needs source maps to carry the hints across.
- One machine, one benchmark. The checker's rules are a sketch: the only proof it knows is a Schema brand.

## The Spar counter

`bench/spar-counter` is the app this started from: the counter from [Spar](https://github.com/SeeThruHead/spar), an Effect UI framework, compiled by Porffor into a 3.9 MB native binary drawing real Qt 6 widgets. It is a C++ shim over Qt Widgets (`shim/qtshim.cpp`), a small fake DOM that maps Spar's DOM writes onto widgets (`src/qtdom.ts`), and Node-style `node:ffi` bindings that Porffor supports. It builds inside a Spar checkout as `apps/native` (it imports the demo's counter and Spar's JSX transform). Against the same counter, it starts in 19 ms and holds 29 MB of private memory, against 40 ms and 66 MB for a Bun-compiled binary of 91 MB.

---

*Upstream Porffor's README follows.*

# Porffor &nbsp;<sup><sub>*(poor-for)*</sup></sub>
An ahead-of-time JavaScript compiler

```sh
curl -fsSL https://porffor.dev/install.sh | sh
```

<hr>

```
$ cat hello.js
console.log('hello world!');
$ porf hello.js
hello world!
$ porf hello.js -o hello
[1.1s] compiled hello.js -> hello (84.0KB)
$ ./hello
hello world!
```

<br>

Porffor is a 100% AOT compiled JS engine/runtime. There is nothing interpreted or compiled just-in-time. Porffor compiles JS to C (with an IR inbetween). We chose this approach because:
- it can be used essentially everywhere
- is relatively easy to emit and compile
- it avoids directly depending on a backend like LLVM or Cranelift
- is easily modifiable post-compile for diverse environments

## Versioning
Porffor releases use a single increasing release number. Releases are automatically published every git push after CI testing.

## Name
`purple` in Welsh is `porffor`. Why purple?
- No other JS engine is purple colored
- Purple is pretty cool
- Purple apparently represents "ambition", which accurately describes this project :)
