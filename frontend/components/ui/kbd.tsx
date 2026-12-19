export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-sm bg-background/70 px-1 font-sans text-xs font-medium select-none">{children}</kbd>;
}
