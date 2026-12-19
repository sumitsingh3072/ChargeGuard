import { DoorPhoto } from "@/components/shared/door-photo";
import type { ExhibitData } from "@/lib/api";

/** A readable page for one piece of proof, as the bank gets it. */
export function Exhibit({ proof: x }: { proof: ExhibitData }) {
  switch (x.kind) {
    case "image":
      // The file needs the owner's session, so Next can't resize it.
      // eslint-disable-next-line @next/next/no-img-element
      return <img src={`/api${x.file.url}`} alt={x.name} className="w-full rounded-xl" />;
    case "file":
      return <a href={`/api${x.file.url}`} target="_blank" rel="noreferrer" className="block rounded-xl bg-neutral-100 px-4 py-8 text-center font-medium break-all underline underline-offset-4">{x.file.name}</a>;
    case "photo_sample":
      return <div className="aspect-[16/8] overflow-hidden rounded-xl"><DoorPhoto /></div>;
    case "policy":
      return <p className="leading-relaxed whitespace-pre-line">{x.text}</p>;
    case "tracking":
      return (
        <ol className="ml-1.5 space-y-4 border-l-2 border-neutral-900 pl-5">
          {x.steps.map((s, i) => (
            <li key={s} className="relative">
              <span className={`absolute top-1.5 -left-[27px] size-3 rounded-full border-2 border-neutral-900 ${i ? "bg-white" : "bg-neutral-900"}`} />
              <span className={i ? "text-neutral-500" : "font-medium"}>{s}</span>
            </li>
          ))}
        </ol>
      );
    case "messages":
      return (
        <div className="space-y-2">
          {x.messages.map((m, i) => <p key={i} className={`w-fit max-w-[80%] rounded-2xl px-4 py-2.5 ${m.from === "store" ? "ml-auto rounded-br-md bg-neutral-900 text-white" : "rounded-bl-md bg-neutral-100"}`}>{m.text}</p>)}
        </div>
      );
    case "record":
      return (
        <dl>
          {x.rows.map(([a, b]) => (
            <div key={a} className="flex justify-between gap-6 border-b border-black/10 py-2.5 last:border-0">
              <dt className="text-neutral-500">{a}</dt>
              <dd className="min-w-0 text-right font-medium break-words">{b}</dd>
            </div>
          ))}
        </dl>
      );
  }
}
