import { dlopen } from "bun:ffi"
import type { Qt } from "./qtdom.ts"

const signatures = {
  qt_init: { returns: "i32", args: [] },
  qt_box: { returns: "i32", args: ["i32"] },
  qt_label: { returns: "i32", args: ["cstring"] },
  qt_button: { returns: "i32", args: ["cstring"] },
  qt_add: { returns: "void", args: ["i32", "i32"] },
  qt_set_text: { returns: "void", args: ["i32", "cstring"] },
  qt_set_name: { returns: "void", args: ["i32", "cstring"] },
  qt_show: { returns: "void", args: ["i32", "cstring"] },
  qt_close: { returns: "void", args: ["i32"] },
  qt_open: { returns: "i32", args: [] },
  qt_pump: { returns: "void", args: [] },
  qt_next_click: { returns: "i32", args: [] },
  qt_click: { returns: "void", args: ["i32"] },
  qt_text: { returns: "cstring", args: ["i32"] },
  qt_grab: { returns: "i32", args: ["i32", "cstring"] },
} as const

const c = (text: string) => Buffer.from(`${text}\0`)

export const load = (path: string): Qt => {
  const { symbols: f } = dlopen(path, signatures)
  return {
    init: () => f.qt_init(),
    box: (vertical) => f.qt_box(vertical),
    label: (text) => f.qt_label(c(text)),
    button: (text) => f.qt_button(c(text)),
    add: (parent, child) => f.qt_add(parent, child),
    setText: (id, text) => f.qt_set_text(id, c(text)),
    setName: (id, text) => f.qt_set_name(id, c(text)),
    show: (id, title) => f.qt_show(id, c(title)),
    close: (id) => f.qt_close(id),
    open: () => f.qt_open(),
    pump: () => f.qt_pump(),
    nextClick: () => f.qt_next_click(),
    click: (id) => f.qt_click(id),
    text: (id) => String(f.qt_text(id)),
    grab: (id, path) => f.qt_grab(id, c(path)),
  }
}
