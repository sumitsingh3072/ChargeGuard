"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Exhibit } from "@/components/app/exhibit";
import { Dot } from "@/components/shared/badges";
import { FileDrop } from "@/components/shared/file-drop";
import { Loading } from "@/components/shared/loading";
import { Modal } from "@/components/shared/modal";
import { Button } from "@/components/ui/button";
import { type ApiError, type Case, type Proof, uploadProof, useBlock } from "@/lib/api";

/** Draws a small picture, so the sample cases can be tried without a real photo. */
async function samplePhoto() {
  const canvas = Object.assign(document.createElement("canvas"), { width: 800, height: 500 });
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#dfe9ff";
  c.fillRect(0, 0, 800, 500);
  c.fillStyle = "#c8925a";
  c.fillRect(270, 170, 260, 200);
  c.fillStyle = "#f3d9b8";
  c.fillRect(380, 170, 40, 200);
  c.fillStyle = "#1b2540";
  c.font = "600 30px sans-serif";
  c.textAlign = "center";
  c.fillText("Sample photo", 400, 440);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  return new File([blob!], "sample-photo.png", { type: "image/png" });
}

/** The proof checklist. Rows open the document, missing ones ask for a file. */
export function ProofList({ dispute: d }: { dispute: Case }) {
  // Name of the proof being added. Empty when it is something extra.
  const [adding, setAdding] = useState<string | null>(null);
  const [view, setView] = useState<Proof | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  const open = d.stage === "open" && !d.working;
  const { data: shown, error } = useBlock("proof_item", view && { id: view.id });
  const add = async (file: File) => {
    setBusy(true);
    setFailed(undefined);
    try {
      await uploadProof(d.id, adding || file.name, file);
      setAdding(null);
    } catch (e) {
      setFailed((e as ApiError).message);
    }
    setBusy(false);
  };
  const ask = (name: string) => { setFailed(undefined); setAdding(name); };
  return (
    <>
      <ul>
        {d.proof?.map((p) => (
          <li key={p.name} className="flex min-h-14 items-center gap-3 border-b last:border-0">
            {p.found ? (
              <>
                <Dot />
                <button type="button" onClick={() => setView(p)} className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-4 rounded-lg text-left text-[15px] underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="min-w-0 break-words">{p.name}</span>
                  <span className="shrink-0 text-sm text-muted-foreground">{p.source}</span>
                </button>
              </>
            ) : (
              <>
                <span className="size-6 shrink-0 rounded-full border-2 border-dashed border-urgent/60" />
                <span className="mr-auto min-w-0 text-[15px]">{p.name}</span>
                {open ? <Button variant="secondary" size="sm" aria-label={`Add ${p.name}`} onClick={() => ask(p.name)}><Plus /> Add</Button> : <span className="text-sm text-muted-foreground">Not sent</span>}
              </>
            )}
          </li>
        ))}
      </ul>
      {open && <Button variant="quiet" size="sm" className="mt-2 -ml-3" onClick={() => ask("")}><Plus /> Add another file</Button>}

      <Modal open={adding !== null} onClose={() => setAdding(null)} title={adding || "Add a file"} text={adding ? "The bank looks for this in a case like yours." : "Anything that backs up your side."}>
        <FileDrop title={busy ? "Adding your file" : "Choose a file or drop it here"} hint="Photo, PDF or screenshot, 4 MB at most" accept="image/jpeg,image/png,image/webp,.pdf" onFile={add} />
        {failed && <p role="alert" className="text-sm text-destructive">{failed}</p>}
        {d.sample && <Button variant="quiet" busy={busy} onClick={async () => add(await samplePhoto())}>Use a sample file</Button>}
      </Modal>
      <Modal open={!!view} onClose={() => setView(null)} title={view?.name ?? ""} text={view ? `From ${view.source.replace("You", "you")}` : undefined} paper className="sm:max-w-lg">
        {shown ? <Exhibit proof={shown} /> : <Loading error={error} className="bg-neutral-100" />}
      </Modal>
    </>
  );
}
