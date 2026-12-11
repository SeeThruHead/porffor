export type Qt = {
  readonly init: () => number
  readonly box: (vertical: number) => number
  readonly label: (text: string) => number
  readonly button: (text: string) => number
  readonly add: (parent: number, child: number) => void
  readonly setText: (id: number, text: string) => void
  readonly setName: (id: number, text: string) => void
  readonly show: (id: number, title: string) => void
  readonly close: (id: number) => void
  readonly open: () => number
  readonly pump: () => void
  readonly nextClick: () => number
  readonly click: (id: number) => void
  readonly text: (id: number) => string
  readonly grab: (id: number, path: string) => number
}

type Listener = (event: FakeEvent) => void

type FakeEvent = {
  readonly type: string
  readonly target: FakeElement
  readonly currentTarget: FakeElement
  readonly button: number
  readonly ctrlKey: boolean
  readonly metaKey: boolean
  readonly shiftKey: boolean
  readonly altKey: boolean
  readonly defaultPrevented: boolean
  readonly preventDefault: () => void
  readonly stopPropagation: () => void
}

const shown = new Set(["h1", "h2", "h3", "h4", "p", "li", "label", "span", "output", "strong"])

class FakeNode {
  parentNode: FakeElement | null = null
  readonly childNodes: Array<FakeNode> = []
  constructor(
    readonly nodeType: number,
    readonly ownerDocument: FakeDocument,
  ) {}
  get parentElement() {
    return this.parentNode
  }
  get firstChild() {
    return this.childNodes[0] ?? null
  }
  get lastChild() {
    return this.childNodes[this.childNodes.length - 1] ?? null
  }
  get nextSibling(): FakeNode | null {
    const siblings = this.parentNode?.childNodes ?? []
    return siblings[siblings.indexOf(this) + 1] ?? null
  }
  get previousSibling(): FakeNode | null {
    const siblings = this.parentNode?.childNodes ?? []
    return siblings[siblings.indexOf(this) - 1] ?? null
  }
  get isConnected() {
    return true
  }
  get textContent(): string {
    return this.childNodes.map((child) => child.textContent).join("")
  }
  set textContent(text: string) {
    this.childNodes.slice().forEach((child) => child.remove())
    if (text !== "") this.appendChild(this.ownerDocument.createTextNode(text))
  }
  insertBefore(node: FakeNode, before: FakeNode | null) {
    if (node.nodeType === 11) {
      node.childNodes.slice().forEach((child) => this.insertBefore(child, before))
      return node
    }
    node.remove()
    const at = before === null ? -1 : this.childNodes.indexOf(before)
    this.childNodes.splice(at === -1 ? this.childNodes.length : at, 0, node)
    node.parentNode = this as unknown as FakeElement
    this.ownerDocument.changed()
    return node
  }
  appendChild(node: FakeNode) {
    return this.insertBefore(node, null)
  }
  append(...nodes: Array<FakeNode>) {
    nodes.forEach((node) => this.appendChild(node))
  }
  removeChild(node: FakeNode) {
    node.remove()
    return node
  }
  remove() {
    const parent = this.parentNode
    if (parent === null) return
    parent.childNodes.splice(parent.childNodes.indexOf(this), 1)
    this.parentNode = null
    this.ownerDocument.changed()
  }
  replaceChildren(...nodes: Array<FakeNode>) {
    this.childNodes.slice().forEach((child) => child.remove())
    nodes.forEach((node) => this.appendChild(node))
  }
  contains(node: FakeNode | null): boolean {
    if (node === null) return false
    if (node === this) return true
    return this.childNodes.some((child) => child.contains(node))
  }
  addEventListener() {}
  removeEventListener() {}
}

class FakeText extends FakeNode {
  #data: string
  constructor(data: string, page: FakeDocument, type = 3) {
    super(type, page)
    this.#data = data
  }
  get data() {
    return this.#data
  }
  set data(text: string) {
    this.#data = text
    this.ownerDocument.changed()
  }
  get nodeValue() {
    return this.#data
  }
  override get textContent() {
    return this.nodeType === 3 ? this.#data : ""
  }
}

class FakeElement extends FakeNode {
  readonly attributes = new Map<string, string>()
  readonly listeners = new Map<string, Array<Listener>>()
  readonly style = {
    values: new Map<string, string>(),
    overflow: "",
    setProperty(name: string, value: string) {
      this.values.set(name, value)
    },
    removeProperty(name: string) {
      this.values.delete(name)
    },
  }
  readonly classList = {
    names: new Set<string>(),
    toggle(name: string, on: boolean) {
      if (on) this.names.add(name)
      else this.names.delete(name)
      return on
    },
    add(name: string) {
      this.names.add(name)
    },
    remove(name: string) {
      this.names.delete(name)
    },
    contains(name: string) {
      return this.names.has(name)
    },
  }
  readonly namespaceURI = "http://www.w3.org/1999/xhtml"
  tabIndex = -1
  disabled = false
  hidden = false
  id = ""
  title = ""
  type = ""
  value = ""
  constructor(
    readonly localName: string,
    page: FakeDocument,
  ) {
    super(localName === "#fragment" ? 11 : 1, page)
  }
  get tagName() {
    return this.localName.toUpperCase()
  }
  get nodeName() {
    return this.tagName
  }
  get children() {
    return this.childNodes.filter((child) => child.nodeType === 1)
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, String(value))
    this.ownerDocument.changed()
  }
  getAttribute(name: string) {
    return this.attributes.get(name) ?? null
  }
  hasAttribute(name: string) {
    return this.attributes.has(name)
  }
  removeAttribute(name: string) {
    this.attributes.delete(name)
    this.ownerDocument.changed()
  }
  toggleAttribute(name: string, on?: boolean) {
    const next = on ?? !this.attributes.has(name)
    if (next) this.setAttribute(name, "")
    else this.removeAttribute(name)
    return next
  }
  override addEventListener(type: string, listener: Listener) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }
  override removeEventListener(type: string, listener: Listener) {
    this.listeners.set(
      type,
      (this.listeners.get(type) ?? []).filter((held) => held !== listener),
    )
  }
  path(): Array<FakeElement> {
    const parent = this.parentNode
    return parent === null || parent.nodeType !== 1 ? [this] : [this, ...parent.path()]
  }
  dispatch(type: string) {
    const flags = { prevented: false, stopped: false }
    const path = this.path()
    const event: FakeEvent & { cancelBubble: boolean; composedPath: () => Array<FakeElement> } = {
      type,
      target: this,
      currentTarget: this,
      button: 0,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      altKey: false,
      get defaultPrevented() {
        return flags.prevented
      },
      get cancelBubble() {
        return flags.stopped
      },
      composedPath: () => path,
      preventDefault: () => {
        flags.prevented = true
      },
      stopPropagation: () => {
        flags.stopped = true
      },
    }
    path.some((node) => {
      ;(node.listeners.get(type) ?? []).forEach((listener) => listener(event))
      return flags.stopped
    })
  }
  closest(): FakeElement | null {
    return null
  }
  querySelector() {
    return null
  }
  querySelectorAll() {
    return []
  }
  focus() {
    this.ownerDocument.activeElement = this
  }
  blur() {}
  scrollIntoView() {}
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0 }
  }
}

type Drawn = { readonly id: number; readonly node: FakeNode; text: string }

const isElement = (node: FakeNode): node is FakeElement => node.nodeType === 1

const kindOf = (node: FakeNode): string => {
  if (!isElement(node)) return node.nodeType === 3 && node.textContent.trim() !== "" ? "text" : ""
  if (node.localName === "button") return "button"
  if (shown.has(node.localName)) return "label"
  return "box"
}

const shapeOf = (node: FakeNode): string => {
  const kind = kindOf(node)
  if (kind !== "box") return kind
  return `box(${node.childNodes.map(shapeOf).filter((shape) => shape !== "").join(",")})`
}

export class FakeDocument extends FakeNode {
  activeElement: FakeElement | null = null
  title = "Spar"
  readonly readyState = "complete"
  readonly body: FakeElement
  readonly documentElement: FakeElement
  readonly defaultView: FakeWindow
  #pending = false
  #shape = ""
  #window = 0
  #drawn: Array<Drawn> = []
  #onDrawn: () => void = () => {}
  constructor(readonly qt: Qt) {
    super(9, undefined as unknown as FakeDocument)
    Object.defineProperty(this, "ownerDocument", { value: this })
    this.documentElement = new FakeElement("html", this)
    this.body = new FakeElement("body", this)
    this.documentElement.appendChild(this.body)
    this.defaultView = new FakeWindow(this)
  }
  createElement(tag: string) {
    return new FakeElement(tag.toLowerCase(), this)
  }
  createElementNS(_namespace: string, tag: string) {
    return new FakeElement(tag, this)
  }
  createTextNode(data: string) {
    return new FakeText(data, this)
  }
  createComment(data: string) {
    return new FakeText(data, this, 8)
  }
  createDocumentFragment() {
    return new FakeElement("#fragment", this)
  }
  getElementById() {
    return null
  }
  querySelector() {
    return null
  }
  querySelectorAll() {
    return []
  }
  whenDrawn(then: () => void) {
    this.#onDrawn = then
  }
  changed() {
    if (this.#pending) return
    this.#pending = true
    setTimeout(() => {
      this.#pending = false
      this.flush()
    }, 0)
  }
  flush() {
    const shape = shapeOf(this.body)
    if (shape !== this.#shape) this.rebuild(shape)
    this.#drawn
      .filter((drawn) => drawn.text !== drawn.node.textContent.trim())
      .forEach((drawn) => {
        drawn.text = drawn.node.textContent.trim()
        this.qt.setText(drawn.id, drawn.text)
      })
    this.#onDrawn()
  }
  rebuild(shape: string) {
    if (this.#window !== 0) this.qt.close(this.#window)
    this.#shape = shape
    this.#drawn = []
    this.#window = this.qt.box(1)
    this.place(this.body, this.#window)
    this.qt.show(this.#window, this.title)
  }
  place(node: FakeNode, into: number) {
    const kind = kindOf(node)
    if (kind === "box") return node.childNodes.forEach((child) => this.place(child, into))
    if (kind === "") return
    const text = node.textContent.trim()
    const id = kind === "button" ? this.qt.button(text) : this.qt.label(text)
    const name = isElement(node) ? node.getAttribute("aria-label") : null
    if (name !== null) this.qt.setName(id, name)
    this.qt.add(into, id)
    this.#drawn = [...this.#drawn, { id, node, text }]
  }
  clicked(id: number) {
    const drawn = this.#drawn.find((each) => each.id === id)
    if (drawn !== undefined && isElement(drawn.node)) drawn.node.dispatch("click")
  }
  grab(path: string) {
    return this.qt.grab(this.#window, path)
  }
  drawnText() {
    return this.#drawn.map((drawn) => this.qt.text(drawn.id))
  }
  buttonNamed(text: string) {
    return this.#drawn.find((drawn) => isElement(drawn.node) && drawn.node.localName === "button" && drawn.text === text)?.id ?? 0
  }
}

class FakeWindow {
  readonly history = { state: null, scrollRestoration: "auto", pushState() {}, replaceState() {} }
  readonly location = { pathname: "/", search: "", hash: "", origin: "app://spar", href: "app://spar/" }
  readonly scrollX = 0
  readonly scrollY = 0
  readonly HTMLElement = FakeElement
  readonly Element = FakeElement
  readonly Node = FakeNode
  constructor(readonly document: FakeDocument) {}
  requestAnimationFrame(then: (time: number) => void) {
    return setTimeout(() => then(0), 16)
  }
  cancelAnimationFrame(handle: number) {
    clearTimeout(handle)
  }
  scrollTo() {}
  addEventListener() {}
  removeEventListener() {}
}

class FakeChannel {
  readonly port1: { onmessage: ((event: unknown) => void) | null; close: () => void } = {
    onmessage: null,
    close: () => {},
  }
  readonly port2 = {
    postMessage: () => {
      setTimeout(() => this.port1.onmessage?.({ data: undefined }), 0)
    },
    close: () => {},
  }
}

export const install = (qt: Qt) => {
  const page = new FakeDocument(qt)
  const target = page.createElement("div")
  const overlays = page.createElement("div")
  page.body.append(target, overlays)
  const globals: Record<string, unknown> = {
    document: page,
    window: page.defaultView,
    Element: FakeElement,
    HTMLElement: FakeElement,
    Node: FakeNode,
    requestAnimationFrame: (then: (time: number) => void) => page.defaultView.requestAnimationFrame(then),
    cancelAnimationFrame: (handle: number) => page.defaultView.cancelAnimationFrame(handle),
    ...(typeof globalThis.MessageChannel === "undefined" ? { MessageChannel: FakeChannel } : {}),
  }
  Object.entries(globals).forEach(([name, value]) => Reflect.set(globalThis, name, value))
  return { page, target, overlays }
}
