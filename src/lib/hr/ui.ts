/** Shared HR / portal geometry: straight edges, aligned fields, no pill chrome. */

/** Single-line controls: fixed height so input and select share one baseline. */
export const hrControl =
  "box-border h-10 w-full appearance-none rounded-none border border-white/15 bg-white/5 px-3 text-sm leading-none text-white placeholder-white/35 outline-none focus:border-cyan/60";

/** Multi-line / free-height fields (textarea). */
export const hrField =
  "box-border w-full rounded-none border border-white/15 bg-white/5 px-3 py-2 text-sm leading-5 text-white placeholder-white/35 outline-none focus:border-cyan/60";

export const hrBtn =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-none border border-transparent bg-gradient-to-r from-magenta to-cyan px-4 text-sm font-medium text-white disabled:opacity-50";

export const hrBtnGhost =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-none border border-white/20 bg-transparent px-4 text-sm font-medium text-white/80 hover:border-white/40 hover:text-white disabled:opacity-50";

export const hrIconBtn = "rounded-none p-2 text-white/55 hover:bg-white/10 hover:text-white";

export const hrPanel = "glass neon-border overflow-hidden rounded-none";

export const hrTh = "px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-white/40";

export const hrTd = "px-4 py-3 align-middle text-sm text-white/75";
