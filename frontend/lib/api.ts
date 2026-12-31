"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import type { Brand } from "@/lib/brands";
import { clock, daysFromNow, type Dispute, type Flag, type LogKind, shortDay, weekDay } from "@/lib/data";

/*
 * Everything the screens can read and do.
 * Reading: `useBlock("disputes", { stage: "open" })`. Blocks asked for at the same moment travel in one request.
 * Changing: `act({ type: "mark_sent", dispute })`. The answer also brings back every block on screen, so nothing is fetched twice.
 */

export class ApiError extends Error {
  constructor(readonly code: string, message: string, readonly fields: Record<string, string> = {}) {
    super(message);
  }
}

// ---------- What the API answers ----------

export interface Me { name: string; store: string; setup_done: boolean; demo: boolean; connected?: Brand[]; open_count?: number }
export interface DisputeList { items: Dispute[]; after: number | null; counts?: Record<"open" | "bank" | "closed", number>; totals?: { currency: string; amount: number }[] }
export interface Proof { id: string; name: string; source: string; found: boolean; size: number }
export interface LogEntry { id: number; at: string; time: string; kind: LogKind; text: string; who: string; dispute?: { id: string; customer: string; amount: number; currency: string } }
export interface Case extends Dispute {
  claim: string;
  opened: string;
  /** Sent back when approving, so nobody approves a case that changed in the meantime. */
  version: number;
  sample: boolean;
  limits: { text: number; file_mb: number };
  draft?: string;
  proof?: Proof[];
  history?: LogEntry[];
  reasons?: { name: string; hint: string }[] | null;
  packet?: { store: string; title: string; subtitle: string; reply: string; exhibits: ExhibitData[] };
}
export type ExhibitData = { id: string; name: string; source: string } & (
  | { kind: "image" | "file"; file: { name: string; type: string; size: number; url: string } }
  | { kind: "policy"; text: string }
  | { kind: "photo_sample" }
  | { kind: "tracking"; steps: string[] }
  | { kind: "messages"; messages: { from: "customer" | "store"; text: string }[] }
  | { kind: "record"; rows: [string, string][] }
);
export interface Connection {
  service: Brand;
  state: "working" | "failing";
  error: string | null;
  sample: boolean;
  active_disputes?: number;
  orders_file?: { name: string | null; orders: number | null };
  webhook?: { url: string; secret: string };
}
export interface Settings {
  profile: { name: string; store: string; email: string; phone: string };
  alerts: Record<"whatsapp" | "email" | "opened" | "three_days" | "one_day" | "result", boolean>;
}
export interface Blocks {
  me: Me;
  disputes: DisputeList;
  dispute: Case;
  proof_item: ExhibitData;
  results: { month: string; won: number; lost: number }[];
  activity: { items: LogEntry[]; after: string | null };
  policies: { id: string; name: string; updated: string | null; text?: string; uses?: number }[];
  connections: Connection[];
  settings: Settings;
}
type Name = keyof Blocks;

// ---------- From the API's units to what the screens show ----------

interface Row {
  id: string; order: string; customer: string; reason: string; gateway: Dispute["gateway"]; amount: number; currency: string; stage: Dispute["stage"];
  reply_by: string | null; changed: string | null; outcome: Dispute["outcome"] | null; flag: Flag | null; note: string | null; working: Dispute["working"] | null; proof_found: number; proof_needed: number;
}

/** The API counts in the smallest unit of a currency, such as paise and cents. */
export function major(amount: number, currency: string) {
  return amount / 10 ** (new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2);
}

function toDispute(r: Row): Dispute {
  const { id, customer, reason, gateway, currency, stage } = r;
  const changed = r.changed ? shortDay(r.changed) : "";
  const today = r.changed && daysFromNow(r.changed) === 0;
  return {
    id, number: r.order.replace(/^#/, ""), customer, reason, gateway, currency, stage,
    amount: major(r.amount, currency),
    daysLeft: stage === "open" && r.reply_by ? daysFromNow(r.reply_by) : undefined,
    when: stage === "open" ? (r.reply_by ? weekDay(r.reply_by) : "No reply date") : stage === "bank" ? (today ? "Sent today" : `Sent ${changed}`) : today ? "Today" : changed,
    outcome: r.outcome ?? undefined, flag: r.flag ?? undefined, note: r.note ?? undefined, working: r.working ?? undefined,
    missing: r.proof_needed - r.proof_found, needed: r.proof_needed,
  };
}

const toEntry = (x: LogEntry): LogEntry => ({ ...x, time: clock(x.at), dispute: x.dispute ? { ...x.dispute, amount: major(x.dispute.amount, x.dispute.currency) } : undefined });

/* eslint-disable @typescript-eslint/no-explicit-any -- raw answers, typed by `Blocks` once converted */
const convert: Partial<Record<Name, (raw: any) => unknown>> = {
  disputes: (raw) => ({ ...raw, items: raw.items.map(toDispute), totals: raw.totals && Object.entries(raw.totals as Record<string, number>).map(([currency, n]) => ({ currency, amount: major(n, currency) })) }),
  dispute: ({ claim, opened, version, sample, limits, draft, proof, history, reasons, packet, ...row }) => ({ ...toDispute(row), claim, opened, version, sample, limits, draft, proof, history: history?.map(toEntry), reasons, packet }),
  activity: (raw) => ({ ...raw, items: raw.items.map(toEntry) }),
};
/* eslint-enable @typescript-eslint/no-explicit-any */

// ---------- Requests ----------

async function request<T>(path: string, init: RequestInit): Promise<T> {
  let answer: Response;
  try {
    answer = await fetch(`/api${path}`, init);
  } catch {
    throw new ApiError("offline", "Can’t reach ChargeGuard. Check your connection and try again.");
  }
  const data = await answer.json().catch(() => null);
  if (answer.ok && data) return data;
  const error = data?.error;
  if (error?.code === "signed_out" && path !== "/v1/auth") location.assign("/login");
  throw error ? new ApiError(error.code, error.message, error.fields) : new ApiError("offline", "ChargeGuard isn’t answering right now. Try again in a minute.");
}

const post = <T,>(path: string, body: object, headers: Record<string, string> = {}) =>
  request<T>(path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

/** Starts the server if it is asleep, so the next click is quick. */
export const wakeUp = () => {
  if (Date.now() - woken < 4 * 60_000) return; // It stays awake for about five minutes.
  woken = Date.now();
  void fetch("/api/health").catch(() => {});
};
let woken = 0;

export type AuthAnswer = { status: "signed_in"; next: string; url?: undefined } | { status: "go"; url: string; next?: undefined } | { status: "check_email" | "done"; next?: undefined; url?: undefined };
export async function auth(body: { type: string } & Record<string, string>) {
  const answer = await post<AuthAnswer>("/v1/auth", body);
  if (answer.status === "signed_in") cache.clear();
  return answer;
}

export async function logOut() {
  await auth({ type: "log_out" }).catch(() => {});
  location.assign("/login");
}

// ---------- Blocks kept in memory ----------

interface Entry { data?: unknown; error?: ApiError; /** Number of the request that filled it. */ from: number }
interface Asked { name: Name; args: object; uses: number }

const cache = new Map<string, Entry>();
const onScreen = new Map<string, Asked>();
const waiting = new Set<string>();
const listeners = new Set<() => void>();
let requests = 0;
let lastRead = 0;

const keyOf = (name: Name, args: object) => `${name} ${JSON.stringify(args)}`;
const tell = () => listeners.forEach((each) => each());
const listen = (each: () => void) => { listeners.add(each); return () => void listeners.delete(each); };

/** Splits blocks into requests. One request can hold 6 blocks and each kind once. */
function pack(keys: Iterable<string>) {
  const packs: Map<Name, string>[] = [];
  for (const key of keys) {
    const name = onScreen.get(key)?.name;
    if (!name) continue;
    const fits = packs.find((x) => !x.has(name) && x.size < 6);
    if (fits) fits.set(name, key);
    else packs.push(new Map([[name, key]]));
  }
  return packs;
}

const askFor = (blocks: Map<Name, string>) => Object.fromEntries([...blocks].map(([name, key]) => [name, onScreen.get(key)!.args]));

/** Keeps an answer, unless a later request already brought something newer. */
function keep(blocks: Map<Name, string>, answer: Record<string, unknown> | ApiError, from: number) {
  for (const [name, key] of blocks) {
    const old = cache.get(key);
    if (old && old.from > from) continue;
    if (answer instanceof ApiError) {
      cache.set(key, { data: old?.data, error: answer, from });
      continue;
    }
    const raw = answer[name] as { error?: ApiError } | undefined;
    if (!raw) continue;
    const bad = !Array.isArray(raw) && typeof raw.error === "object" && raw.error ? raw.error : undefined;
    cache.set(key, bad ? { error: new ApiError(bad.code, bad.message), from } : { data: convert[name]?.(raw) ?? raw, from });
  }
  tell();
}

async function load(keys: Iterable<string>) {
  lastRead = Date.now();
  await Promise.all(pack(keys).map(async (blocks) => {
    const from = ++requests;
    keep(blocks, await post<Record<string, unknown>>("/v1/read", askFor(blocks)).catch((e: ApiError) => e), from);
  }));
}

/** Reads everything on screen again. */
export const refresh = () => load([...onScreen.keys()]);

function want(key: string) {
  // Waits for the other parts of the screen, so they share one request.
  if (!waiting.size) queueMicrotask(() => { const keys = [...waiting]; waiting.clear(); void load(keys); });
  waiting.add(key);
}

/** One block of data. Shows what is known at once, then brings it up to date. Pass `null` to wait. */
export function useBlock<N extends Name>(name: N, args: object | null): { data?: Blocks[N]; error?: ApiError } {
  const key = args && keyOf(name, args);
  const entry = useSyncExternalStore(listen, () => (key ? cache.get(key) : undefined), () => undefined);
  useEffect(() => {
    if (!key) return;
    const asked = onScreen.get(key) ?? { name, args: JSON.parse(key.slice(name.length + 1)), uses: 0 };
    asked.uses++;
    onScreen.set(key, asked);
    want(key);
    return () => { if (!--asked.uses) onScreen.delete(key); };
  }, [key, name]);
  return (entry ?? {}) as { data?: Blocks[N]; error?: ApiError };
}

/** Who is signed in. Every part of the app asks for the same block, so it is only read once. */
const ME = { with: ["connected", "open_count"] };
export const useMe = () => useBlock("me", ME);

/** Keeps showing the last value while a new one loads. */
export function useLast<T>(value: T | undefined) {
  const [last, setLast] = useState(value);
  if (value !== undefined && value !== last) setLast(value);
  return value ?? last;
}

/** Reads blocks once, for lists that grow. */
export async function readOnce<N extends Name>(name: N, args: object): Promise<Blocks[N]> {
  const answer = await post<Record<string, { error?: ApiError }>>("/v1/read", { [name]: args });
  if (answer[name].error) throw new ApiError(answer[name].error.code, answer[name].error.message);
  return (convert[name]?.(answer[name]) ?? answer[name]) as Blocks[N];
}

/** Reads again every two seconds while something is running. */
export function usePoll(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => { if (!document.hidden) void refresh(); }, 2000);
    return () => clearInterval(t);
  }, [on]);
}

/** Catches up when the owner comes back to the tab. */
export function useFresh() {
  useEffect(() => {
    const onShow = () => { if (!document.hidden && Date.now() - lastRead > 30_000) void refresh(); };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);
}

// ---------- Changes ----------

export type Answer = { status: string; action?: string; message?: string; text?: string; size?: number; to?: string; orders?: number; texts?: { id: string; text: string }[] };

/** A reply that is still being saved. What follows waits for it, so an older draft is never used. */
let saving: Promise<unknown> = Promise.resolve();

/** Runs one action. `showAfter` waits that long before the screen changes, so an animation can finish. */
export async function act(action: { type: string } & Record<string, unknown>, showAfter = 0): Promise<Answer> {
  await saving;
  const [first, ...rest] = pack(onScreen.keys());
  const from = ++requests;
  // The same key on both tries, so the action can't run twice.
  const key = { "Idempotency-Key": `${Date.now()}-${Math.random().toString(36).slice(2)}` };
  const send = () => post<Answer & Record<string, unknown>>("/v1/actions", { ...action, ...(first && { read: askFor(first) }) }, key);
  let answer;
  try {
    answer = await send().catch((e: ApiError) => { if (e.code === "offline") return send(); throw e; });
  } catch (e) {
    // Someone or something else changed the case: show how it is now.
    if (e instanceof ApiError && ["changed", "not_ready", "not_found"].includes(e.code)) void refresh();
    throw e;
  }
  const show = () => {
    for (const old of cache.keys()) if (!onScreen.has(old)) cache.delete(old);
    if (first) keep(first, answer, from);
    if (rest.length) void load(rest.flatMap((x) => [...x.values()]));
  };
  if (showAfter) setTimeout(show, showAfter);
  else show();
  return answer;
}

const complain = (e: unknown) => void toast.error(e instanceof ApiError ? e.message : "Something went wrong. Try again.");

/** Runs an action and says so when it fails. Answers with nothing in that case. */
export const tryAct = (...args: Parameters<typeof act>) => act(...args).catch(complain);

export const saveDraft = (dispute: string, text: string) => (saving = tryAct({ type: "save_draft", dispute, text }));

function offerUndo(title: string, action: string) {
  // The case has left the list by then. This brings it back if it couldn't be sent.
  for (const wait of [12_000, 20_000]) setTimeout(() => void refresh(), wait);
  toast.success(title, {
    description: "You have 10 seconds to undo.",
    duration: 9500,
    action: {
      label: "Undo",
      onClick: async () => {
        const answer = await tryAct({ type: "undo", action });
        if (answer?.status === "too_late") toast.error("Too late to undo. It’s already on its way.");
      },
    },
  });
}

/** Sends an approved reply. Throws when it wasn't taken, which puts the slider back. */
export async function sendReply(d: Case, text: string, onStopped: () => void) {
  const answer = await act({ type: "send_reply", dispute: d.id, text, version: d.version }, 700).catch((e) => { complain(e); throw e; });
  if (answer.status === "blocked") {
    toast.error(`${d.gateway} won’t take this reply`, { description: answer.message, action: { label: "Fix it", onClick: onStopped } });
    throw new ApiError("blocked", answer.message ?? "");
  }
  setTimeout(() => offerUndo("Reply approved", answer.action!), 700);
}

export async function acceptLoss(d: Case) {
  const answer = await tryAct({ type: "accept_loss", dispute: d.id, version: d.version });
  if (answer) offerUndo("Loss accepted", answer.action!);
  return !!answer;
}

export async function markSent(id: string) {
  const answer = await tryAct({ type: "mark_sent", dispute: id });
  if (answer) offerUndo("Marked as sent", answer.action!);
}

export interface SheetCheck { file: string | null; name: string; orders: number; found: string[]; missing: string[]; ok: boolean }

function upload<T>(file: File, fields: Record<string, string>) {
  if (file.size > 4 * 1024 * 1024) throw new ApiError("too_large", "Files can be 4 MB at most.");
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  body.set("file", file);
  return request<T>("/v1/files", { method: "POST", body });
}

export const uploadOrders = async (file: File) => upload<SheetCheck>(file, { purpose: "orders" });

export async function uploadProof(dispute: string, name: string, file: File) {
  await upload(file, { purpose: "proof", dispute, name });
  await refresh();
}
