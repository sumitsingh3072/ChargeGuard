import { cn } from "@/lib/utils";

const tints = [["#ffd7c2", "#8a3a12"], ["#cfe1ff", "#1d448f"], ["#d3f0df", "#125a3c"], ["#ffe5a8", "#6e4a00"], ["#f9d2da", "#8a2340"], ["#d6eef2", "#135260"]];

/** Round badge with a customer's initials. `onSky` is white, for use on the sky. */
export function Initials({ name, onSky, className }: { name: string; onSky?: boolean; className?: string }) {
  const [background, color] = tints[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % tints.length];
  return (
    <span aria-hidden className={cn("grid size-10 shrink-0 place-items-center rounded-full text-sm font-semibold", onSky && "bg-white text-(--sky-ink)", className)} style={onSky ? undefined : { background, color }}>
      {name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
    </span>
  );
}
