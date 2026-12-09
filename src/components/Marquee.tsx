const items = [
  "Applied AI",
  "LLM agents",
  "Computer vision",
  "3D & AR",
  "Data engineering",
  "Predictive analytics",
  "RAG systems",
  "Automation",
  "Product design",
];

export function Marquee() {
  return (
    <div className="relative flex overflow-hidden border-y border-white/10 py-5 [mask-image:linear-gradient(90deg,transparent,#000_12%,#000_88%,transparent)]">
      <div className="marquee flex shrink-0 gap-10 pr-10">
        {[...items, ...items].map((item, i) => (
          <span key={i} className="flex items-center gap-10 text-sm uppercase tracking-widest text-white/40">
            {item} <span className="text-violet">/</span>
          </span>
        ))}
      </div>
    </div>
  );
}
