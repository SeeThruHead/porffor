import ts from "typescript"

const root = new URL("..", import.meta.url).pathname
const [entry = "bench"] = Bun.argv.slice(2)

const program = ts.createProgram([`${root}src/${entry}.ts`], {
  strict: true,
  noEmit: true,
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  allowImportingTsExtensions: true,
})
const checker = program.getTypeChecker()
const sources = program.getSourceFiles().filter((file) => file.fileName.startsWith(`${root}src/`))

const nodesOf = (node: ts.Node): ReadonlyArray<ts.Node> => [node, ...node.getChildren().flatMap(nodesOf)]

const brandsOf = (type: ts.Type, depth = 0): ReadonlyArray<string> => {
  if (depth > 4) return []
  const brand = type.getProperty("~effect/Brand")
  const own = brand ? checker.getTypeOfSymbol(brand).getProperties().map((key) => key.name) : []
  const parts = type.isUnion() ? type.types.flatMap((part) => brandsOf(part, depth + 1)) : []
  const elements = checker.isArrayType(type) || checker.isTupleType(type) ? checker.getTypeArguments(type as ts.TypeReference).flatMap((part) => brandsOf(part, depth + 1)) : []
  return [...new Set([...own, ...parts, ...elements])]
}

const casts = sources.flatMap((file) =>
  nodesOf(file)
    .filter((node) => ts.isAsExpression(node) || ts.isTypeAssertionExpression(node))
    .filter((node) => !ts.isConstTypeReference(node.type))
    .map((node) => ({ node, file, brands: brandsOf(checker.getTypeFromTypeNode(node.type)) }))
    .filter((cast) => cast.brands.length > 0),
)
const forged = new Set(process.env.TRUST_CASTS === undefined ? casts.flatMap((cast) => cast.brands) : [])

const isNumber = (node: ts.Node) => (checker.getTypeAtLocation(node).flags & ts.TypeFlags.NumberLike) !== 0
const isObject = (node: ts.Node) => {
  const type = checker.getTypeAtLocation(node)
  return (type.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection)) !== 0 && !checker.isArrayType(type)
}
const fromSchema = (node: ts.Node) => {
  const brands = brandsOf(checker.getTypeAtLocation(node))
  return brands.length > 0 && brands.every((brand) => !forged.has(brand))
}
const readonlyField = (access: ts.PropertyAccessExpression) => {
  const symbol = checker.getSymbolAtLocation(access.name)
  return symbol !== undefined && (ts as unknown as { isReadonlySymbol?: (symbol: ts.Symbol) => boolean }).isReadonlySymbol?.(symbol) !== false
}
const arithmetic = new Set([ts.SyntaxKind.PlusToken, ts.SyntaxKind.MinusToken, ts.SyntaxKind.AsteriskToken, ts.SyntaxKind.SlashToken])

const proven = (node: ts.Expression): boolean => {
  if (ts.isParenthesizedExpression(node)) return proven(node.expression)
  if (ts.isNumericLiteral(node)) return true
  if (ts.isPropertyAccessExpression(node)) return proven(node.expression) && readonlyField(node)
  if (ts.isBinaryExpression(node) && arithmetic.has(node.operatorToken.kind)) return isNumber(node) && proven(node.left) && proven(node.right)
  return fromSchema(node)
}

const span = (node: ts.Node) => `${node.getStart()}-${node.getEnd()}`
const units = (file: ts.SourceFile) => {
  const name = file.fileName.slice(`${root}src/`.length)
  return name === `${entry}.ts` ? [name, "main"] : [name]
}

type Hint = { readonly type: "object" | "number"; readonly trusted: boolean }

const hintsIn = (file: ts.SourceFile): ReadonlyArray<readonly [string, Hint]> =>
  nodesOf(file).flatMap((node): ReadonlyArray<readonly [string, Hint]> => {
    if (ts.isPropertyAccessExpression(node) && isObject(node.expression)) return [[`get:${span(node)}`, { type: "object", trusted: proven(node.expression) }]]
    if (!ts.isBinaryExpression(node)) return []
    const sides = [
      ["opl", node.left],
      ["opr", node.right],
    ] as const
    return sides
      .filter(([, side]) => isNumber(side) && !ts.isNumericLiteral(side))
      .map(([kind, side]) => [`${kind}:${span(node)}`, { type: "number", trusted: proven(side) }] as const)
  })

const hints = Object.fromEntries(sources.flatMap((file) => hintsIn(file).flatMap(([key, hint]) => units(file).map((unit) => [key.replace(":", `:${unit}:`), hint] as const))))

await Bun.write(`${root}dist/${entry}.hints.json`, JSON.stringify(hints, null, 1))

const local = sources.flatMap(hintsIn)
console.log(`hints: ${local.filter(([, hint]) => hint.trusted).length} trusted, ${local.filter(([, hint]) => !hint.trusted).length} guarded`)
casts.forEach((cast) => {
  const { line } = cast.file.getLineAndCharacterOfPosition(cast.node.getStart())
  console.log(`not trusted: ${cast.file.fileName.slice(root.length)}:${line + 1} casts into Schema brand ${cast.brands.join(", ")}`)
})
local.forEach(([key, hint]) => console.log(`  ${hint.trusted ? "trusted" : "guarded"} ${hint.type} ${key}`))
