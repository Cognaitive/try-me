"use client";

import { Rotate3d } from "lucide-react";
import { Reveal } from "@/components/Reveal";
import { TryMePreview } from "@/components/tryme/TryMePreview";
import { Badge, GradientText, NeonButton, Section } from "@/components/ui";

const points = [
  "See the watch on your wrist through your camera, in real time",
  "True-to-life product visuals for an accurate fit",
  "Drops into any storefront",
];

export function TryMe3D() {
  return (
    <Section id="try-me" className="py-20">
      <div className="grid items-center gap-10 lg:grid-cols-2">
        <Reveal>
          <Badge className="mb-5">
            <Rotate3d size={13} className="text-cyan" /> Interactive preview
          </Badge>
          <h2 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl md:text-5xl">
            Try products on, <GradientText>before you buy</GradientText>
          </h2>
          <p className="mt-4 max-w-lg text-white/60">
            Try Me is our drop-in try-on experience, starting with watches.
            Explore the watch interactively, or switch to live camera try-on and see it on your own wrist.
          </p>
          <ul className="mt-6 space-y-2">
            {points.map((p) => (
              <li key={p} className="flex items-center gap-2 text-sm text-white/70">
                <span className="h-1.5 w-1.5 rounded-full bg-cyan" /> {p}
              </li>
            ))}
          </ul>
          <div className="mt-8">
            <NeonButton href="/products/try-me">Explore Try Me</NeonButton>
          </div>
        </Reveal>

        <Reveal delay={0.1}>
          <TryMePreview className="aspect-square rounded-3xl" />
        </Reveal>
      </div>
    </Section>
  );
}
