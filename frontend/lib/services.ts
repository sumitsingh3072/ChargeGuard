import type { Brand } from "@/lib/brands";

interface Service {
  does: string;
  /** False while only sample data can be connected. */
  live: boolean;
  /** What to ask for. `demo` connects sample data without real details. */
  fields: { key: string; label: string; demo: string }[];
  where?: string;
}

export const services: Record<Brand, Service> = {
  Razorpay: { does: "Payments in India", live: true, fields: [{ key: "key_id", label: "Key ID", demo: "rzp_test_demo1234" }, { key: "key_secret", label: "Key secret", demo: "demo-secret-1234" }], where: "Razorpay dashboard in test mode, Account and settings, API keys" },
  PayPal: { does: "PayPal worldwide", live: true, fields: [{ key: "client_id", label: "Client ID", demo: "demo-client-1234" }, { key: "secret", label: "Secret", demo: "demo-secret-1234" }], where: "PayPal developer dashboard, Sandbox, Apps and credentials" },
  Stripe: { does: "Cards worldwide", live: false, fields: [{ key: "key", label: "Restricted key", demo: "rk_test_demo1234" }] },
  PhonePe: { does: "UPI payments in India", live: false, fields: [{ key: "client_id", label: "Client ID", demo: "demo-client-1234" }, { key: "client_secret", label: "Client secret", demo: "demo-secret-1234" }] },
  Shopify: { does: "Orders, invoices and customers", live: false, fields: [{ key: "store", label: "Store address", demo: "tamarind-home.myshopify.com" }] },
  WooCommerce: { does: "Orders from a WordPress store", live: false, fields: [{ key: "store", label: "Store address", demo: "tamarindhome.example" }, { key: "consumer_key", label: "Consumer key", demo: "ck_demo1234" }, { key: "consumer_secret", label: "Consumer secret", demo: "cs_demo1234" }] },
  Spreadsheet: { does: "Orders from any other store", live: true, fields: [] },
  WhatsApp: { does: "Alerts on your phone", live: false, fields: [{ key: "phone", label: "Phone number", demo: "+91 98765 43210" }] },
};

export const demoKeys = (name: Brand) => Object.fromEntries(services[name].fields.map((f) => [f.key, f.demo]));
