import { load } from "./qt-node.ts"
import { run } from "./app.ts"

run(load(process.env.SPAR_QT_SHIM ?? `${process.execPath.replace(/[^/]*$/, "")}libqtshim.so`))
