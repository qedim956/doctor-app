"use client";

import { Button } from "@/components/ui/button";

/** The browser's print dialog: "Save as PDF" gives the PDF (no PDF library needed). */
export function PrintButton() {
  return (
    <Button type="button" onClick={() => window.print()} className="print:hidden">
      Çap et / PDF kimi saxla
    </Button>
  );
}
