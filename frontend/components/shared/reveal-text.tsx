/** Text that comes in word by word. Plain CSS, so it plays before any script has loaded. */
export function RevealText({ as: Tag = "p", gap = 55, className, children }: { as?: "h1" | "p"; gap?: number; className?: string; children: string }) {
  return (
    <Tag className={className}>
      <span className="sr-only">{children}</span>
      {children.split(" ").map((word, i) => (
        <span key={i} aria-hidden><span className="inline-block motion-safe:animate-reveal" style={{ animationDelay: `${i * gap}ms` }}>{word}</span>{" "}</span>
      ))}
    </Tag>
  );
}
