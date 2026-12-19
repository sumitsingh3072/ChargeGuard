/** What the screens show, how it is written, and the samples on the public pages. */

export type Gateway = "Razorpay" | "Stripe" | "PayPal" | "PhonePe";
export type Stage = "open" | "bank" | "closed";
/** Something that needs the owner's attention beyond a normal reply. */
export type Flag = "more" | "failed" | "again" | "unclear" | "order";
export type LogKind = "new" | "proof" | "sent" | "won" | "lost" | "edit" | "warn";

/** One dispute as it looks in a list. */
export interface Dispute {
  id: string;
  /** Order number. */
  number: string;
  customer: string;
  reason: string;
  gateway: Gateway;
  currency: string;
  amount: number;
  stage: Stage;
  /** Days until the reply is due, for open disputes. */
  daysLeft?: number;
  when: string;
  outcome?: "Won" | "Lost" | "Closed";
  flag?: Flag;
  /** Says what happened, shown with the flag or the result. */
  note?: string;
  /** Something is still running: writing the reply, or sending the decision. */
  working?: "draft" | "send" | "accept";
  /** Pieces of proof not found yet, out of those needed. */
  missing: number;
  needed: number;
}

export const flagNames: Record<Flag, string> = { more: "More proof needed", failed: "Not sent", again: "Disputed again", unclear: "Pick a reason", order: "Order details needed" };

export const money = (d: Pick<Dispute, "currency" | "amount">) =>
  new Intl.NumberFormat(d.currency === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency: d.currency,
    ...(d.currency === "INR" && Number.isInteger(d.amount) && { maximumFractionDigits: 0 }),
  }).format(d.amount);

export const dueText = (d: Dispute) =>
  d.daysLeft === undefined ? d.when : d.daysLeft < 0 ? "Reply date passed" : d.daysLeft === 0 ? "Due today" : d.daysLeft === 1 ? "Due tomorrow" : `${d.daysLeft} days left`;

export const isUrgent = (d: Dispute) => d.daysLeft !== undefined && d.daysLeft <= 3;

const format = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat("en-GB", options);
  return (at: string | Date) => f.format(new Date(at));
};
/** "16 Dec" */
export const shortDay = format({ day: "numeric", month: "short" });
/** "Wed 16 Dec" */
export const weekDay = (at: string) => format({ weekday: "short", day: "numeric", month: "short" })(at).replace(",", "");
export const clock = format({ hour: "2-digit", minute: "2-digit" });
const longDay = format({ day: "numeric", month: "long" });

/** Calendar days from today, in the owner's own time zone. */
export function daysFromNow(at: string) {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((day(new Date(at)) - day(new Date())) / 86_400_000);
}

/** "Today", "Yesterday" or "9 December" */
export const dayName = (at: string) => ({ 0: "Today", [-1]: "Yesterday" })[daysFromNow(at)] ?? longDay(at);

interface Sample extends Dispute {
  claim: string;
  draft: string;
  proof: { name: string; source: string; found: boolean }[];
}

const p = (name: string, source: string, found = true) => ({ name, source, found });

/** For the public pages only. The demo store gets its own samples from the API. */
export const samples: Sample[] = [
  {
    id: "1048", number: "1048", customer: "Ananya Rao", reason: "Item not received", gateway: "Razorpay", currency: "INR", amount: 4299,
    stage: "open", missing: 0, needed: 4, daysLeft: 1, when: "Wed 16 Dec",
    proof: [p("Invoice", "Shopify"), p("Tracking history", "Courier"), p("Door photo and signature", "Courier"), p("Shipping policy", "Your policies")],
    claim: "I never got my parcel.",
    draft: "Order #1048 was delivered on 2 December at 14:12, seven days before this dispute was opened. The courier photographed the parcel at the customer’s door and recorded a signature in the customer’s name.",
  },
  {
    id: "1039", number: "1039", customer: "Marcus Webb", reason: "Not as described", gateway: "Stripe", currency: "USD", amount: 128,
    stage: "open", missing: 1, needed: 4, daysLeft: 3, when: "Fri 18 Dec",
    proof: [p("Product page", "Shopify"), p("Customer messages", "Your upload"), p("Return policy", "Your policies"), p("Photo of the packed item", "Your upload", false)],
    claim: "The colour is nothing like the website.",
    draft: "The product page shows this lamp in brass under daylight and lists the finish as brushed brass. The customer was offered a free return on 7 December and did not reply.",
  },
  {
    id: "1051", number: "1051", customer: "Kabir Sethi", reason: "Charged twice", gateway: "Razorpay", currency: "INR", amount: 1850,
    stage: "open", missing: 0, needed: 3, daysLeft: 5, when: "Sun 20 Dec",
    proof: [p("Both payment records", "Razorpay"), p("Both invoices", "Shopify"), p("Tracking for each order", "Courier")],
    claim: "You charged my card two times.",
    draft: "The two payments belong to two separate orders, placed eleven minutes apart. Both were packed, shipped and delivered.",
  },
  {
    id: "1022", number: "1022", customer: "Elena Fischer", reason: "Refund not received", gateway: "PayPal", currency: "USD", amount: 84,
    stage: "open", missing: 1, needed: 3, daysLeft: 8, when: "Wed 23 Dec",
    proof: [p("Refund policy", "Your policies"), p("Customer messages", "Your upload"), p("Refund record", "PayPal", false)],
    claim: "I returned it and never got my money.",
    draft: "No refund record was found for this order. Add the record if the refund was paid, or accept the loss.",
  },
  {
    id: "1057", number: "1057", customer: "Rohan Iyer", reason: "Not authorised", gateway: "Razorpay", currency: "INR", amount: 12999,
    stage: "open", missing: 1, needed: 4, daysLeft: 9, when: "Thu 24 Dec",
    proof: [p("Payment verification", "Razorpay"), p("Two earlier orders", "Shopify"), p("Matching address", "Shopify"), p("Tracking history", "Courier", false)],
    claim: "I did not make this purchase.",
    draft: "The payment passed bank verification, and the delivery address matches two earlier orders from the same customer.",
  },
  {
    id: "1009", number: "1009", customer: "Hannah Cole", reason: "Not as described", gateway: "PayPal", currency: "USD", amount: 212,
    stage: "open", missing: 1, needed: 3, daysLeft: 6, when: "Mon 21 Dec",
    proof: [p("Product page", "Shopify"), p("Customer messages", "Your upload"), p("Photo of the packed item", "Your upload", false)],
    claim: "The table has a different finish.",
    draft: "The product page shows the oak finish the customer received. The listing has close-up photos of the same finish, and the customer saw them before ordering.",
  },
];
