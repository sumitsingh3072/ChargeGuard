/** Places orders can come from. ChargeGuard treats them all the same once they are in. */
export const storeKinds = ["Shopify", "WooCommerce", "Spreadsheet"] as const;
export type StoreKind = (typeof storeKinds)[number];

export const isStore = (name: string): name is StoreKind => (storeKinds as readonly string[]).includes(name);

/** Columns looked for in an orders file. The first three are needed to match an order to a dispute. */
export const columns = [
  { name: "Order number", needed: true },
  { name: "Amount", needed: true },
  { name: "Email or phone", needed: true },
  { name: "Order date", needed: false },
  { name: "Tracking number", needed: false },
];

const sampleOrders = [
  ["1048", "Ananya Rao", "4299"], ["1039", "Marcus Webb", "128"], ["1051", "Kabir Sethi", "1850"], ["1022", "Elena Fischer", "84"], ["1057", "Rohan Iyer", "12999"],
  ["1060", "Sara Lindqvist", "46"], ["1009", "Hannah Cole", "212"], ["0958", "Vikram Shah", "3400"], ["1063", "Mei Tanaka", "73"],
];

/** An orders file that matches the sample disputes. */
export function sampleSheet() {
  const sold = new Date(Date.now() - 50 * 86_400_000).toISOString().slice(0, 10);
  const rows = sampleOrders.map(([number, name, amount], i) => `${number},${sold},${name},customer${i + 1}@example.com,${amount},DEMO${number}`);
  return new File([["Order number,Date,Customer,Email,Amount,Tracking number", ...rows].join("\n")], "sample-orders.csv", { type: "text/csv" });
}
