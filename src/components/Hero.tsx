"use client";

import Image from "next/image";
import { motion } from "framer-motion";
import { NeonButton } from "@/components/ui";

export function Hero() {
  return (
    <section className="relative mx-auto flex min-h-[88vh] max-w-6xl flex-col items-center justify-center px-5 text-center sm:px-6">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="flex flex-col items-center"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          className="mb-8"
        >
          <Image
            src="/brand/logo-dark.png"
            alt="cogn·ai·tive"
            width={520}
            height={203}
            className="h-auto w-[min(88vw,420px)] sm:w-[480px]"
            priority
          />
        </motion.div>
        <h1 className="font-display text-3xl font-semibold leading-[1.1] tracking-tight text-white sm:text-5xl md:text-6xl">
          Intelligence that ships as a product.
        </h1>
        <p className="mt-6 max-w-xl text-base text-white/60 sm:text-lg">
          Software-as-a-service and service-as-a-service for teams who want AI turned into real,
          working leverage, not slideware.
        </p>
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25, duration: 0.6 }}
          className="mt-9 flex flex-wrap items-center justify-center gap-3"
        >
          <NeonButton href="/products">Explore products</NeonButton>
          <NeonButton href="/contact" variant="ghost">
            Book a call
          </NeonButton>
        </motion.div>
      </motion.div>
    </section>
  );
}
