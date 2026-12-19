import { siPaypal, siPhonepe, siRazorpay, siShopify, siStripe, siWhatsapp, siWoo } from "simple-icons";

const marks = { Stripe: siStripe, PayPal: siPaypal, PhonePe: siPhonepe, Razorpay: siRazorpay, Shopify: siShopify, WhatsApp: siWhatsapp, WooCommerce: siWoo };

export type Brand = keyof typeof marks | "Spreadsheet";

/** The logo shape and colour, or undefined for a plain spreadsheet. */
export const markOf = (name: Brand) => (name === "Spreadsheet" ? undefined : marks[name]);

export const gateways: Brand[] = ["Razorpay", "PayPal", "Stripe", "PhonePe"];
