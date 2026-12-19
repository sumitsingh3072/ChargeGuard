import { cn } from "@/lib/utils";

interface Props extends Omit<React.ComponentProps<"button">, "onChange"> {
  checked: boolean;
  onChange: (on: boolean) => void;
}

export function Switch({ checked, onChange, className, ...props }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn("inline-flex h-6 w-10.5 shrink-0 items-center rounded-full p-0.5 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50", checked ? "bg-brand-strong" : "bg-input", className)}
      {...props}
    >
      <span className={cn("size-5 rounded-full bg-white shadow-sm transition-transform duration-200", checked && "translate-x-4.5")} />
    </button>
  );
}
