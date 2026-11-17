import { Mails } from "lucide-react";

// A neutral mail symbol; the accompanying app name comes from configuration.
export function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <Mails size={21} strokeWidth={1.7} />
    </span>
  );
}
