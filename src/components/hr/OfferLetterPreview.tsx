"use client";

import { useMemo, useState } from "react";
import { Download, Loader2 } from "lucide-react";

/** Renders offer HTML in a sandboxed iframe; Download PDF builds a real .pdf file. */
export function OfferLetterPreview({
  html,
  fileName = "cognaitive-offer-letter",
}: {
  html: string;
  fileName?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const srcDoc = useMemo(() => {
    const trimmed = html.trim();
    if (!trimmed) {
      return `<!DOCTYPE html><html><body style="font-family:system-ui;padding:2rem;color:#666">No offer letter yet.</body></html>`;
    }
    if (/<html[\s>]/i.test(trimmed)) return trimmed;
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      body{font-family:Georgia,"Times New Roman",serif;max-width:720px;margin:2rem auto;padding:0 1.25rem 3rem;color:#111;line-height:1.45;font-size:15px}
      h1{font-size:1.45rem} h2{font-size:1.05rem;border-bottom:1px solid #ccc;padding-bottom:.2rem}
      table{width:100%;border-collapse:collapse} th,td{text-align:left;padding:.35rem .5rem;border-bottom:1px solid #e2e2e2}
      th{width:32%;color:#444}
    </style></head><body>${trimmed}</body></html>`;
  }, [html]);

  async function downloadPdf() {
    setBusy(true);
    setError("");
    try {
      const [{ jsPDF }, html2canvasMod] = await Promise.all([import("jspdf"), import("html2canvas")]);
      const html2canvas = html2canvasMod.default;

      const parsed = new DOMParser().parseFromString(srcDoc, "text/html");
      const host = document.createElement("div");
      host.setAttribute("aria-hidden", "true");
      host.style.cssText =
        "position:fixed;left:-12000px;top:0;width:794px;padding:32px 40px;background:#fff;color:#111;box-sizing:border-box;";
      for (const node of Array.from(parsed.head.querySelectorAll("style"))) {
        host.appendChild(node.cloneNode(true));
      }
      host.append(...Array.from(parsed.body.childNodes).map((n) => n.cloneNode(true)));
      document.body.appendChild(host);

      const canvas = await html2canvas(host, {
        scale: 2,
        useCORS: true,
        backgroundColor: "#ffffff",
        logging: false,
        windowWidth: 794,
      });
      document.body.removeChild(host);

      const img = canvas.toDataURL("image/jpeg", 0.95);
      const pdf = new jsPDF({ unit: "pt", format: "a4", orientation: "portrait" });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const margin = 28;
      const usableW = pageW - margin * 2;
      const imgH = (canvas.height * usableW) / canvas.width;

      let heightLeft = imgH;
      let position = margin;
      pdf.addImage(img, "JPEG", margin, position, usableW, imgH);
      heightLeft -= pageH - margin * 2;

      while (heightLeft > 0) {
        position = margin - (imgH - heightLeft);
        pdf.addPage();
        pdf.addImage(img, "JPEG", margin, position, usableW, imgH);
        heightLeft -= pageH - margin * 2;
      }

      pdf.save(`${fileName.replace(/[^\w.-]+/g, "-")}.pdf`);
    } catch (e) {
      console.error("[offer] pdf download failed", e);
      setError("Could not build the PDF. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="overflow-hidden rounded-none border border-white/10 bg-[#1a1a1c]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-white/[0.04] px-3 py-2">
        <span className="text-[11px] uppercase tracking-wide text-white/45">Offer preview</span>
        <div className="flex items-center gap-2">
          {error && (
            <span className="text-xs text-red-400" role="alert">
              {error}
            </span>
          )}
          <button
            type="button"
            onClick={() => void downloadPdf()}
            disabled={busy || !html.trim()}
            className="inline-flex h-8 items-center gap-1.5 rounded-none border border-cyan/40 bg-cyan/10 px-3 text-xs text-cyan hover:bg-cyan/20 disabled:opacity-50"
          >
            {busy ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
            Download PDF
          </button>
        </div>
      </div>
      <div className="max-h-[min(70vh,820px)] overflow-auto bg-[#2a2a2e] p-3 sm:p-5">
        <div className="mx-auto max-w-[794px] overflow-hidden rounded-sm bg-white shadow-[0_8px_40px_rgba(0,0,0,0.45)]">
          <iframe
            title="Offer letter preview"
            sandbox=""
            srcDoc={srcDoc}
            className="block h-[min(68vh,780px)] w-full border-0 bg-white"
          />
        </div>
      </div>
    </div>
  );
}
