'use client';
export function UsagePreferencesButton() {
  return <button type="button" className="min-h-11 text-start underline" data-usage-ignore onClick={()=>window.dispatchEvent(new Event('usage-preferences'))}>העדפות מדידת שימוש</button>;
}
