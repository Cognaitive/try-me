"use client";

import dynamic from "next/dynamic";
import { SoftFailBoundary } from "@/components/SoftFailBoundary";

const DarkVeil = dynamic(() => import("@/components/DarkVeil/DarkVeil"), { ssr: false });

export function AnimatedBackground() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {/* CSS fallback always present so content stays readable if WebGL fails */}
      <div className="absolute inset-0 bg-[#040d25]" />
      <div className="absolute -left-1/4 top-[-20%] h-[70%] w-[70%] rounded-full bg-[radial-gradient(circle,rgba(77,124,255,0.28),transparent_65%)] blur-3xl" />
      <div className="absolute -right-1/4 bottom-[-10%] h-[60%] w-[60%] rounded-full bg-[radial-gradient(circle,rgba(36,79,208,0.22),transparent_65%)] blur-3xl" />
      <div className="absolute inset-0">
        <SoftFailBoundary fallback={null}>
          <DarkVeil
            hueShift={0}
            noiseIntensity={0}
            scanlineIntensity={0}
            speed={2}
            scanlineFrequency={33}
            warpAmount={1}
            resolutionScale={1}
          />
        </SoftFailBoundary>
      </div>
      <div className="absolute inset-0 bg-[#040d25]/40" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,transparent_0%,#040d25_72%)]" />
    </div>
  );
}
