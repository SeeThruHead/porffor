import { dlopen, toString } from "node:ffi"
import type { Qt } from "./qtdom.ts"

const signatures = {
  qt_init: { return: "i32", arguments: [] },
  qt_box: { return: "i32", arguments: ["i32"] },
  qt_label: { return: "i32", arguments: ["string"] },
  qt_button: { return: "i32", arguments: ["string"] },
  qt_add: { return: "void", arguments: ["i32", "i32"] },
  qt_set_text: { return: "void", arguments: ["i32", "string"] },
  qt_set_name: { return: "void", arguments: ["i32", "string"] },
  qt_show: { return: "void", arguments: ["i32", "string"] },
  qt_close: { return: "void", arguments: ["i32"] },
  qt_open: { return: "i32", arguments: [] },
  qt_pump: { return: "void", arguments: [] },
  qt_next_click: { return: "i32", arguments: [] },
  qt_click: { return: "void", arguments: ["i32"] },
  qt_text: { return: "pointer", arguments: ["i32"] },
  qt_grab: { return: "i32", arguments: ["i32", "string"] },
} as const

export const load = (path: string): Qt => {
  const { functions: f } = dlopen(path, signatures)
  return {
    init: () => f.qt_init(),
    box: (vertical) => f.qt_box(vertical),
    label: (text) => f.qt_label(text),
    button: (text) => f.qt_button(text),
    add: (parent, child) => f.qt_add(parent, child),
    setText: (id, text) => f.qt_set_text(id, text),
    setName: (id, text) => f.qt_set_name(id, text),
    show: (id, title) => f.qt_show(id, title),
    close: (id) => f.qt_close(id),
    open: () => f.qt_open(),
    pump: () => f.qt_pump(),
    nextClick: () => f.qt_next_click(),
    click: (id) => f.qt_click(id),
    text: (id) => toString(f.qt_text(id)),
    grab: (id, path) => f.qt_grab(id, path),
  }
}
