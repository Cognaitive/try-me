"use client";

import Image from "next/image";
import Link from "next/link";
import { motion, useMotionTemplate, useMotionValue, useSpring } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import type { Tool } from "@/data/tools";
import { cn } from "@/lib/cn";

const statusLabel: Record<Tool["status"], string> = {
  live: "Live",
  beta: "Beta",
  "coming-soon": "In development",
};

export function StatusPill({ status }: { status: Tool["status"] }) {
  const live = status === "live";
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-white/70">
      <span className={cn("h-1.5 w-1.5 rounded-full", live ? "bg-emerald-400" : "bg-amber-400", "animate-pulse")} />
      {statusLabel[status]}
    </span>
  );
}

export function ToolCard({ tool }: { tool: Tool }) {
  const href = tool.category === "product" ? `/products/${tool.slug}` : `/services/${tool.slug}`;
  const rx = useSpring(useMotionValue(0), { stiffness: 150, damping: 15 });
  const ry = useSpring(useMotionValue(0), { stiffness: 150, damping: 15 });
  const transform = useMotionTemplate`perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg)`;

  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    ry.set(((e.clientX - r.left) / r.width - 0.5) * 10);
    rx.set(-((e.clientY - r.top) / r.height - 0.5) * 10);
  };
  const reset = () => {
    rx.set(0);
    ry.set(0);
  };

  return (
    <motion.div style={{ transform }} onMouseMove={onMove} onMouseLeave={reset} className="h-full [transform-style:preserve-3d]">
      <Link
        href={href}
        className="glass neon-border group flex h-full flex-col overflow-hidden rounded-2xl transition-shadow duration-300 hover:glow"
      >
        <div className="relative aspect-[16/10] overflow-hidden border-b border-white/8 bg-ink">
          <Image
            src={tool.thumbnail}
            alt=""
            fill
            className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            sizes="(max-width: 768px) 100vw, 33vw"
          />
          <div className="absolute right-3 top-3">
            <StatusPill status={tool.status} />
          </div>
        </div>
        <div className="flex flex-1 flex-col justify-between p-6">
          <div>
            <h3 className="font-display text-xl font-semibold">{tool.name}</h3>
            <p className="mt-1 text-sm text-white/50">{tool.tagline}</p>
            <p className="mt-4 text-sm leading-relaxed text-white/65">{tool.summary}</p>
          </div>
          <span className="mt-6 inline-flex items-center gap-1 text-sm text-white/70 transition-colors group-hover:text-white">
            Explore <ArrowUpRight size={16} className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </span>
        </div>
      </Link>
    </motion.div>
  );
}
