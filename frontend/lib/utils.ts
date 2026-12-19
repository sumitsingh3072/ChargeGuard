export { cn } from "cn";

/** Pauses, for the demo on the landing page. */
export const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export const isEmail = (text: string) => /^\S+@\S+\.\S+$/.test(text);

/** "1 order", "3 orders" */
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
