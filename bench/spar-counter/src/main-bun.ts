import { load } from "./qt-bun.ts"
import { run } from "./app.ts"

run(load(process.env.SPAR_QT_SHIM ?? `${import.meta.dir}/../shim/libqtshim.so`))
