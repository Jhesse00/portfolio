import { useState } from "react";
import { Check, FileImage, HardDrive, Lock, Server, ShieldCheck, Wifi } from "lucide-react";
import type { Project } from "@/data/projects";

function ScannerPreview() {
  const [scanned, setScanned] = useState(false);
  return (
    <div className="flex h-full flex-col bg-[#0f1115] p-3.5 text-[#e5e5e5]">
      <div className="flex items-center justify-between border-b border-white/[0.08] pb-2 text-[9px] font-semibold tracking-wider text-muted-foreground">
        <span className="flex items-center gap-1.5"><ShieldCheck className="h-3 w-3 text-primary" />METADATA SCANNER</span>
        <span>Illustrative sample</span>
      </div>
      <button
        onClick={() => setScanned(true)}
        className="btn-tactile mt-3 flex min-h-11 flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-white/[0.14] bg-white/[0.02] p-3 text-center transition-all hover:border-primary/40 hover:bg-white/[0.04] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
        aria-label="Show illustrative metadata findings"
      >
        {scanned ? <><Check className="h-5 w-5 text-emerald-400" /><span className="mt-2 text-[10px] font-semibold">Example: GPS, device, and timestamp metadata</span></> : <><FileImage className="h-5 w-5" /><span className="mt-2 text-[10px] font-semibold">sample-photo.jpg</span><span className="text-[9px] text-muted-foreground">Show example findings; use Try demo to scan a file</span></>}
      </button>
    </div>
  );
}

function NetworkPreview() {
  const nodes = [
    { icon: Wifi, label: "WAN", pos: "left-3 top-[42%]" },
    { icon: Lock, label: "Firewall", pos: "left-[38%] top-[15%]" },
    { icon: Server, label: "Proxmox", pos: "right-3 top-[42%]" },
    { icon: HardDrive, label: "Docker", pos: "left-[38%] bottom-2" },
  ];
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0a0d10] p-3">
      <span className="absolute left-2 top-2 text-[9px] text-muted-foreground">Illustrative lab topology</span>
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 300 120" aria-hidden="true"><path d="M42 62 L132 30 L258 62 L132 98 Z M132 30 L132 98" fill="none" stroke="hsl(var(--primary) / 0.55)" strokeWidth="1.5" strokeDasharray="6 6" /></svg>
      {nodes.map(({ icon: Icon, label, pos }) => <span key={label} className={`absolute ${pos} flex w-14 flex-col items-center rounded-lg border border-white/10 bg-[#14171c] p-1.5 text-[8px] text-foreground/80`}><Icon className="mb-1 h-3 w-3 text-primary" />{label}</span>)}
    </div>
  );
}

export function ProjectPreview({ project }: { project: Project }) {
  if (project.previewImage) return (
    <figure className="overflow-hidden rounded-xl border border-border/80 bg-muted/50">
      <a href={project.previewImage} target="_blank" rel="noopener noreferrer" aria-label={`Open full-size evidence for ${project.title}`} className="block focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
        <img src={project.previewImage} alt={project.previewAlt} loading="lazy" className="aspect-[16/10] w-full bg-white object-contain" />
      </a>
      <figcaption className="min-h-16 px-3 py-2 text-xs leading-5 text-muted-foreground">{project.previewCaption}</figcaption>
    </figure>
  );
  return <div className="h-40 overflow-hidden rounded-xl border border-border/80 bg-muted/50">{project.category === "Security tool" ? <ScannerPreview /> : <NetworkPreview />}</div>;
}
