"use client";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  text?: string;
  /** Sits above the title, such as a logo. */
  top?: React.ReactNode;
  /** White page in both themes, for documents the bank will see. */
  paper?: boolean;
  className?: string;
  children: React.ReactNode;
}

/** The pop-up used across the app. Scrolls inside itself when the content is tall. */
export function Modal({ open, onClose, title, text, top, paper, className, children }: Props) {
  return (
    <Dialog open={open} onOpenChange={(on) => !on && onClose()}>
      <DialogContent className={cn("flex max-h-[90dvh] flex-col gap-5 overflow-y-auto rounded-[24px] p-6 text-base sm:max-w-md sm:p-8", paper && "bg-white text-[15px] text-neutral-900 [&_[data-slot=dialog-close]]:text-neutral-900 [&_[data-slot=dialog-close]]:hover:bg-neutral-100", className)}>
        {top}
        <div className={cn(!top && "pr-8")}>
          <DialogTitle className="text-2xl leading-tight font-semibold tracking-[-0.02em] break-words">{title}</DialogTitle>
          {text && <DialogDescription className={cn("mt-1.5 text-[15px]", paper && "text-neutral-500")}>{text}</DialogDescription>}
        </div>
        {children}
      </DialogContent>
    </Dialog>
  );
}
