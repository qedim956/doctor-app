"use client";

import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";

/** The browser's print dialog: "Save as PDF" gives the PDF (no PDF library needed). */
export function PrintButton() {
  const { t } = useI18n();
  return (
    <Button type="button" onClick={() => window.print()} className="print:hidden">
      {t("print.button")}
    </Button>
  );
}
