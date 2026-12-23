"use client";

import { useRef, useState } from "react";
import { ProductIcon } from "@/components/ui/product-icon";
import {
  baskets, districts, growthLabels, nationalGrowth, reinforcementCount, specialties,
  type District, type Specialty,
} from "./planning";
import styles from "./planning.module.css";

const supportLabel = "נדרש חיזוק אזורי";
const targetLabel = "קצב הגידול הנוכחי תואם את היעד";
const regionalGroups = [
  {
    key: "support",
    label: supportLabel,
    explanation: "לפי התכנון, במחוז הזה יש צורך להגדיל את מספר המומחים בתחומים האלה. ייתכן שמשרד הבריאות ישקיע בהוספת תקני התמחות במחוז כדי לענות על הצורך.",
  },
  {
    key: "target",
    label: targetLabel,
    explanation: "לפי התכנון, קצב הגידול הנוכחי בתחום מתאים ליעד במחוז. משרד הבריאות עשוי לתת עדיפות להשקעה בתחומים אחרים במחוז. גם כאן עשויים להיפתח תקני התמחות נוספים.",
  },
] as const;
const alphabetical = [...specialties].sort((a, b) => a.name.localeCompare(b.name, "he"));
const nationalGroups = [...Object.values(growthLabels), null].map((growth) => ({
  label: growth ? `מקצועות שבהם צפוי גידול ארצי ${growth}` : "מקצועות ללא קצב גידול ארצי מוגדר",
  items: alphabetical.filter((item) => nationalGrowth(item) === growth),
})).filter(({ items }) => items.length > 0);

export function DistrictDashboard() {
  const [district, setDistrict] = useState<District>("north");
  const [selected, setSelected] = useState<Specialty | null>(null);
  const [explanation, setExplanation] = useState<(typeof regionalGroups)[number]["key"] | null>(null);
  const comparison = useRef<HTMLElement>(null);
  const location = districts.find(({ id }) => id === district)!.location;
  const total = specialties.length;
  const growth = selected && nationalGrowth(selected);

  function changeDistrict(id: District) {
    setDistrict(id);
    setExplanation(null);
  }

  function compare(specialty: Specialty | null, fromList = false) {
    setSelected(specialty);
    if (!specialty) return;
    if (fromList && comparison.current && window.matchMedia("(max-width: 880px)").matches) {
      comparison.current.focus({ preventScroll: true });
      comparison.current.scrollIntoView({ block: "start" });
    }
  }

  return (
    <section id="districts" aria-label="תכנון ההתמחויות לפי מחוז" className={styles.dashboard}>
      <div className={styles.regions} role="group" aria-label="בחירת מחוז">
        {districts.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={district === id} onClick={() => changeDistrict(id)}>
            {label}
          </button>
        ))}
      </div>

      <div className={styles.panels}>
        <section className={styles.fields} aria-labelledby="district-title">
          <h2 id="district-title" aria-live="polite">
            <ProductIcon name="location" />תחומי ההתמחות {location}
          </h2>
          <p className={styles.hint}>
            לחצו על תחום כדי להשוות אותו בין המחוזות.
            <a className={styles.mobileLink} href="#district-comparison">להשוואה בין מחוזות ↓</a>
          </p>
          {regionalGroups.map(({ key, label, explanation: text }) => {
            const needsSupport = key === "support";
            const items = alphabetical.filter(({ byDistrict }) => baskets[byDistrict[district]].reinforce === needsSupport);
            if (!items.length) return null;
            const open = explanation === key;
            return (
              <div key={key} className={styles.group} data-target={!needsSupport}>
                <h3>
                  {label}
                  <span>{items.length}</span>
                  <button type="button" className={styles.info} aria-label={`הסבר על ${label}`}
                    aria-expanded={open} aria-controls={`explanation-${key}`}
                    onClick={() => setExplanation(open ? null : key)}
                    onKeyDown={(event) => { if (event.key === "Escape") setExplanation(null); }}>
                    <svg width="19" height="19" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor">
                      <circle cx="10" cy="10" r="8.5" strokeWidth="1.5" />
                      <path d="M10 9v5" strokeWidth="1.9" strokeLinecap="round" />
                      <circle cx="10" cy="5.8" r="1.15" fill="currentColor" stroke="none" />
                    </svg>
                  </button>
                </h3>
                <p hidden={!open} className={styles.explanation} id={`explanation-${key}`}>{text}</p>
                <div className={styles.chips}>
                  {items.map((item) => (
                    <button key={item.name} type="button" aria-pressed={item === selected}
                      aria-controls="district-comparison" onClick={() => compare(item === selected ? null : item, true)}>
                      {item.name}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </section>

        <section className={styles.comparison} ref={comparison} id="district-comparison"
          aria-labelledby="compare-title" tabIndex={-1}>
          <h2 id="compare-title"><ProductIcon name="compare" />השוואה בין מחוזות</h2>
          <div className={styles.selection}>
            <div className={styles.picker}>
              <select aria-label="בחירת תחום להשוואה" value={selected?.name ?? ""}
                onChange={(event) => compare(alphabetical.find(({ name }) => name === event.target.value) ?? null)}>
                <option value="">כל תחומי ההתמחות</option>
                {nationalGroups.map(({ label, items }) => (
                  <optgroup key={label} label={label}>
                    {items.map(({ name }) => <option key={name}>{name}</option>)}
                  </optgroup>
                ))}
              </select>
            </div>
            {selected && (
              <output className={styles.national}>
                {growth ? `גידול ארצי ${growth}` : "קצב הגידול הארצי אינו חד־משמעי"}
              </output>
            )}
          </div>

          <div aria-live="polite" aria-atomic="true">
            <p className={styles.question}>
              {selected ? "הצורך בחיזוק לפי מחוז" : `בכמה מתוך ${total} תחומים נדרש חיזוק אזורי?`}
            </p>
            <div className={styles.chart}>
              {districts.map(({ id, label }) => {
                const basket = selected && baskets[selected.byDistrict[id]];
                const value = reinforcementCount(id);
                return (
                  <button key={id} type="button" aria-pressed={district === id}
                    onClick={() => changeDistrict(id)}>
                    <span>{label}</span>
                    {basket ? (
                      <span className={styles.result} data-reinforce={basket.reinforce}>
                        <strong>{basket.reinforce ? supportLabel : targetLabel}</strong>
                      </span>
                    ) : (
                      <>
                        <span className={styles.track} aria-hidden="true">
                          <span style={{ width: `${100 * value / total}%` }} />
                        </span>
                        <strong>{value}</strong>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          {selected ? (
            <button type="button" className={styles.reset} onClick={() => compare(null)}>
              חזרה לכל תחומי ההתמחות
            </button>
          ) : (
            <p className={styles.caption}>כל פס מציג את מספר התחומים שבהם נדרש חיזוק במחוז. טבלת התכנון אינה מפרטת כמה תקנים ייפתחו ומתי.</p>
          )}
          <a className={styles.mobileLink} href="#districts">לתחומי ההתמחות {location} ↑</a>
          <div className={styles.source}>
            <p>המידע מבוסס על טבלת התכנון המחוזית ועל המלצות הוועדה המייעצת לתכנון כוח אדם ברפואה.</p>
            <details>
              <summary>מה תפקיד הוועדה ואיך נקבעו היעדים?</summary>
              <p>הוועדה מייעצת למשרד הבריאות כמה רופאות ורופאים מומחים יידרשו בכל תחום. בגיבוש ההמלצות לשנת 2035 היא בחנה בין היתר את גידול האוכלוסייה, את מספר הרופאים שצפויים לפרוש ואת היקף ההכשרה של מתמחים.</p>
              <p>בכל תחום הציעה הוועדה יעד ארצי למספר המומחים הפעילים ל־100 אלף תושבים. שיעור המומחים כיום שונה ממחוז למחוז, ולכן גם היקף החיזוק הדרוש כדי להגיע ליעד עשוי להשתנות.</p>
              <p>סיווג התחומים לפי מחוז בדף הזה לקוח מטבלת התכנון. היעדים עוזרים לתכנן את ההכשרה ואינם מבטיחים פתיחת תקן במחלקה מסוימת.</p>
              <a href="https://www.gov.il/BlobFolder/news/15102026-03/he/NEWS_spokesmanship_15102026-03.pdf" target="_blank" rel="noopener noreferrer">
                <ProductIcon name="document" width={17} height={17} />לדוח הוועדה המלא (PDF)
                <span className="sr-only"> (נפתח בחלון חדש)</span>
              </a>
            </details>
          </div>
        </section>
      </div>
    </section>
  );
}
