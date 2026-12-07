import { TERMS_NOTICE } from "@/lib/terms-consent";

export function TermsNotice() {
  return (
    <ul className="list-disc space-y-3 ps-5 text-sm leading-7 text-slate-700">
      {TERMS_NOTICE.map((paragraph) => <li key={paragraph}>{paragraph}</li>)}
    </ul>
  );
}
