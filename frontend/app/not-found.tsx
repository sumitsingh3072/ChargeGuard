import Link from "next/link";
import { SkyPanel } from "@/components/shared/sky";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="min-h-dvh p-2 sm:p-3">
      <SkyPanel className="grid min-h-[calc(100dvh-1.5rem)] place-items-center rounded-[28px] px-6 text-center sm:rounded-[36px]">
        <div>
          <h1 className="text-[clamp(2.5rem,7vw,5rem)] leading-none font-semibold tracking-[-0.045em] text-balance">This page isn’t here</h1>
          <p className="mt-5 text-lg text-balance opacity-85">The link may be old. Your disputes are safe.</p>
          <Button asChild variant="sky" size="lg" className="mt-8"><Link href="/dashboard">Go to disputes</Link></Button>
        </div>
      </SkyPanel>
    </main>
  );
}
