"use client";

import { Command as Primitive } from "cmdk";
import { SearchIcon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export function CommandDialog({ title, description, children, ...props }: React.ComponentProps<typeof Dialog> & { title: string; description: string }) {
  return (
    <Dialog {...props}>
      <DialogContent showCloseButton={false} className="top-[12dvh] block translate-y-0 overflow-hidden rounded-[22px] p-0 sm:top-1/4 sm:max-w-lg">
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <DialogDescription className="sr-only">{description}</DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function Command({ className, ...props }: React.ComponentProps<typeof Primitive>) {
  return <Primitive className={cn("flex flex-col overflow-hidden p-2", className)} {...props} />;
}

export function CommandInput(props: React.ComponentProps<typeof Primitive.Input>) {
  return (
    <div className="flex items-center gap-2.5 rounded-2xl bg-muted px-4">
      <SearchIcon className="size-[18px] shrink-0 text-muted-foreground" />
      <Primitive.Input className="h-12 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground" {...props} />
    </div>
  );
}

export function CommandList(props: React.ComponentProps<typeof Primitive.List>) {
  return <Primitive.List className="mt-2 max-h-[min(22rem,60dvh)] scroll-py-1 overflow-y-auto outline-none no-scrollbar" {...props} />;
}

export function CommandEmpty(props: React.ComponentProps<typeof Primitive.Empty>) {
  return <Primitive.Empty className="py-8 text-center text-[15px] text-muted-foreground" {...props} />;
}

export function CommandItem({ className, ...props }: React.ComponentProps<typeof Primitive.Item>) {
  return <Primitive.Item className={cn("flex h-13 cursor-pointer items-center gap-3 rounded-2xl px-3 text-[15px] outline-none select-none data-selected:bg-muted", className)} {...props} />;
}
