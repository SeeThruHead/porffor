import { decodeOrders, revenue, type Orders } from "./orders.ts"

const honest = decodeOrders(JSON.parse('[{"_tag":"Paid","qty":3,"price":2}]'))
const forged = JSON.parse('[{"_tag":"Paid","qty":"3","price":2}]') as Orders

console.log(`honest=${revenue(honest)} forged=${revenue(forged)}`)
