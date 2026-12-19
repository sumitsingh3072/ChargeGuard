"use client";

import { FileUp } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

interface Props {
  title: string;
  hint: string;
  accept: string;
  onFile: (file: File) => void;
  /** Takes less room, for when a file is already chosen. */
  small?: boolean;
}

/** A box to choose a file or drop one on. */
export function FileDrop({ title, hint, accept, onFile, small }: Props) {
  const [over, setOver] = useState(false);
  const take = (files: FileList | null) => files?.[0] && onFile(files[0]);
  return (
    <label
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}
      className={cn("flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-5 text-center transition-colors hover:bg-muted has-focus-visible:border-ring", small ? "py-5" : "py-10", over && "border-ring bg-muted")}
    >
      <FileUp aria-hidden className="size-7 text-brand-text" strokeWidth={1.75} />
      <span className="font-semibold break-all">{title}</span>
      <span className="text-sm text-muted-foreground">{hint}</span>
      <input type="file" accept={accept} className="sr-only" onChange={(e) => { take(e.target.files); e.target.value = ""; }} />
    </label>
  );
}
