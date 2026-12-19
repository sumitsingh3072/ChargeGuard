import { useId } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface Props extends React.ComponentProps<"input"> {
  label: string;
  hint?: string;
  error?: string;
  /** Sits on the right of the label, such as a link. */
  aside?: React.ReactNode;
}

/** A labelled input with its hint and error text. */
export function Field({ label, hint, error, aside, className, ...props }: Props) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className={className}>
      <div className="mb-2 flex items-center justify-between gap-4 text-[15px]">
        <label htmlFor={id} className="font-medium">{label}</label>
        {aside}
      </div>
      <Input id={id} aria-invalid={!!error} aria-describedby={note ? `${id}-note` : undefined} className="h-12 rounded-xl bg-card px-4 text-base md:text-base" {...props} />
      {note && <p id={`${id}-note`} role={error ? "alert" : undefined} className={cn("mt-2 text-sm", error ? "text-destructive" : "text-muted-foreground")}>{note}</p>}
    </div>
  );
}
