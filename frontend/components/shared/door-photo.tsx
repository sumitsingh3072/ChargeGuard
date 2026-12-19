import { cn } from "@/lib/utils";

/** Courier photo of the parcel at the door. */
export function DoorPhoto({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMax slice" role="img" aria-label="Courier photo of a parcel at a front door" className={cn("block size-full", className)}>
      <defs>
        <linearGradient id="wall" x1="0" x2="1" y2="1"><stop stopColor="#f6e2cd" /><stop offset="1" stopColor="#e5bf9d" /></linearGradient>
        <linearGradient id="floor" x2="0" y2="1"><stop stopColor="#c9ab92" /><stop offset="1" stopColor="#a98a72" /></linearGradient>
      </defs>
      <rect width="320" height="200" fill="url(#wall)" />
      <rect x="84" width="126" height="146" fill="#fff6ec" />
      <rect x="94" width="106" height="146" fill="var(--logo-b)" />
      <path d="M94 0h106v146h-18V14h-70v132H94z" fill="#000" fillOpacity=".18" />
      <rect x="114" y="18" width="30" height="46" rx="2" fill="#fff" fillOpacity=".13" /><rect x="150" y="18" width="30" height="46" rx="2" fill="#fff" fillOpacity=".13" />
      <rect x="114" y="74" width="30" height="62" rx="2" fill="#fff" fillOpacity=".13" /><rect x="150" y="74" width="30" height="62" rx="2" fill="#fff" fillOpacity=".13" />
      <circle cx="190" cy="80" r="4" fill="#ffd28a" />
      <rect x="232" y="42" width="26" height="18" rx="2" fill="#2b2f38" /><path d="M239 47v8M245 47v8M251 47v8" stroke="#ffd28a" strokeWidth="2" />
      <rect y="146" width="320" height="54" fill="url(#floor)" /><path d="M0 146h320v4H0z" fill="#8f725c" />
      <path d="M92 158h112l14 24H78z" fill="#6f7f63" /><path d="M98 162h100l8 14H88z" fill="#82946f" />
      <path d="M148 186h96l44-14-62-8z" fill="#5d4434" opacity=".45" />
      <path d="M136 112h78v74h-78z" fill="#d79a5d" /><path d="M214 112l24-12v72l-24 14z" fill="#a86f3b" /><path d="M136 112l26-12h76l-24 12z" fill="#ecbb82" />
      <path d="M168 112h14v74h-14z" fill="#f3d6ae" /><path d="M168 112l25-12h14l-25 12z" fill="#fbe7c8" />
      <rect x="188" y="148" width="20" height="26" rx="1.5" fill="#fff" /><path d="M192 154h12M192 159h12M192 164h7" stroke="#444" strokeWidth="1.5" />
      <path d="M260 146c-2-26 2-38 10-50-2 18 4 30-2 50zM268 146c2-20 10-30 22-36-4 14-6 24-14 36zM262 146c-4-16-12-24-22-28 2 12 8 22 14 28z" fill="#5f8a5a" />
      <path d="M250 144h34l-5 28h-24z" fill="#c8643a" /><path d="M248 142h38v7h-38z" fill="#de7c4f" />
    </svg>
  );
}
