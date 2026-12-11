import { Schema } from "effect"

export const Order = Schema.Struct({
  _tag: Schema.Literals(["Paid", "Refunded"]),
  qty: Schema.Finite,
  price: Schema.Finite,
}).pipe(Schema.brand("Order"))

export type Order = typeof Order.Type

export const Orders = Schema.Array(Order)

export type Orders = typeof Orders.Type

const deepFreeze = <A>(value: A): A => {
  if (typeof value !== "object" || value === null) return value
  Object.values(value).forEach(deepFreeze)
  return Object.freeze(value)
}

const frozen = process.env.FREEZE !== undefined

export const decodeOrders = (input: unknown): Orders => (frozen ? deepFreeze(Schema.decodeUnknownSync(Orders)(input)) : Schema.decodeUnknownSync(Orders)(input))

export const revenue = (orders: Orders): number =>
  orders.reduce((sum, order) => (order._tag === "Paid" ? sum + order.qty * order.price : sum - order.qty * order.price), 0)

export const ordersJson = (count: number): string =>
  JSON.stringify(
    Array.from({ length: count }, (_, index) => ({
      _tag: index % 7 === 0 ? "Refunded" : "Paid",
      qty: (index % 5) + 1,
      price: (index % 13) * 1.25,
    })),
  )
