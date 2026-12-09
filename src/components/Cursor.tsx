"use client";

import { useEffect, useState } from "react";
import { motion, useMotionValue, useSpring } from "framer-motion";

const INTERACTIVE = "a, button, input, textarea, select, label, [role='button']";

export function Cursor() {
  const [hovering, setHovering] = useState(false);
  const [down, setDown] = useState(false);

  const x = useMotionValue(-100);
  const y = useMotionValue(-100);
  const ringX = useSpring(x, { stiffness: 300, damping: 28, mass: 0.5 });
  const ringY = useSpring(y, { stiffness: 300, damping: 28, mass: 0.5 });

  useEffect(() => {
    const fine =
      window.matchMedia("(pointer: fine)").matches &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!fine) return;

    const applyCursorMode = () => {
      const arFullscreen = document.documentElement.classList.contains("ar-fullscreen-active");
      document.documentElement.classList.toggle("has-custom-cursor", !arFullscreen);
    };

    applyCursorMode();
    const observer = new MutationObserver(applyCursorMode);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    const move = (e: MouseEvent) => {
      x.set(e.clientX);
      y.set(e.clientY);
      const target = e.target as HTMLElement | null;
      setHovering(Boolean(target?.closest(INTERACTIVE)));
    };
    const onDown = () => setDown(true);
    const onUp = () => setDown(false);

    window.addEventListener("mousemove", move);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("mouseup", onUp);

    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("mouseup", onUp);
      observer.disconnect();
      document.documentElement.classList.remove("has-custom-cursor");
    };
  }, [x, y]);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[100] hidden md:block">
      {/* pointer-events is not inherited; without this the ring sits under the mouse at z-100 and swallows clicks */}
      <motion.div
        className="pointer-events-none fixed left-0 top-0 h-1.5 w-1.5 rounded-full bg-cyan [translate:-50%_-50%]"
        style={{ x, y }}
      />
      <motion.div
        className="pointer-events-none fixed left-0 top-0 h-9 w-9 rounded-full border border-white/40 [translate:-50%_-50%]"
        style={{ x: ringX, y: ringY }}
        animate={{ scale: down ? 0.8 : hovering ? 1.7 : 1, opacity: hovering ? 1 : 0.6 }}
        transition={{ type: "spring", stiffness: 300, damping: 20 }}
      />
    </div>
  );
}
