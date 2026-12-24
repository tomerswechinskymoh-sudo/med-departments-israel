"use client";

import { useRef, useState } from "react";
import { ProductIcon } from "@/components/ui/product-icon";
import {
  districts, growthLabels, nationalGrowth, regionalCounts, regionalLevel, regionalLevels, specialties,
  type District, type RegionalLevel, type Specialty,
} from "./planning";
import styles from "./planning.module.css";

const levels = {
  significant: {
    label: "משמעותי",
    explanation: "בתחומים האלה משרד הבריאות מתכנן להשקיע בהרחבת ההכשרה במחוז בהיקף גדול יחסית. ההשקעה עשויה להגדיל את מספר תקני ההתמחות בבתי החולים באזור.",
  },
  moderate: {
    label: "מתון",
    explanation: "בתחומים האלה צפוי תגבור בהיקף בינוני ביחס לשאר התחומים במחוז. ייתכן שיתווספו תקני התמחות בחלק מבתי החולים באזור, בהתאם לצרכים המקומיים.",
  },
  limited: {
    label: "מצומצם",
    explanation: "לפי טבלת התכנון, היקף ההכשרה במחוז תואם את היעד בתחומים האלה. הצורך בתגבור נוסף מצומצם, ועדיין עשויים להיפתח תקני התמחות חדשים.",
  },
} satisfies Record<RegionalLevel, { label: string; explanation: string }>;
const alphabetical = [...specialties].sort((a, b) => a.name.localeCompare(b.name, "he"));
const nationalGroups = [...Object.values(growthLabels), null].map((growth) => ({
  label: growth ? `מקצועות שבהם צפוי גידול ארצי ${growth}` : "מקצועות ללא קצב גידול ארצי מוגדר",
  items: alphabetical.filter((item) => nationalGrowth(item) === growth),
})).filter(({ items }) => items.length > 0);

export function DistrictDashboard() {
  const [district, setDistrict] = useState<District>("north");
  const [selected, setSelected] = useState<Specialty | null>(null);
  const [explanation, setExplanation] = useState<RegionalLevel | null>(null);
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
          {regionalLevels.map((key) => {
            const { label, explanation: text } = levels[key];
            const items = alphabetical.filter(({ byDistrict }) => regionalLevel[byDistrict[district]] === key);
            const open = explanation === key;
            return (
              <div key={key} className={styles.group} data-level={key}>
                <h3>
                  מקצועות שבהם צפוי תגבור אזורי {label}
                  <span>{items.length}</span>
                  <button type="button" className={styles.info} aria-label={`הסבר על תגבור אזורי ${label}`}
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
                {items.length === 0 && <p className={styles.empty}>אין מקצועות ברמת תגבור זו במחוז שבחרתם.</p>}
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
              {selected ? "התגבור הצפוי לפי מחוז" : "מספר המקצועות בכל רמת תגבור"}
            </p>
            <div className={styles.chart} data-overview={!selected}>
              {!selected && (
                <div className={styles.legend} aria-hidden="true">
                  <span>מחוז</span>
                  {regionalLevels.map((key) => <span key={key} data-level={key}>{levels[key].label}</span>)}
                </div>
              )}
              {districts.map(({ id, label }) => {
                const level = selected && regionalLevel[selected.byDistrict[id]];
                const counts = regionalCounts(id);
                return (
                  <button key={id} type="button" aria-pressed={district === id}
                    onClick={() => changeDistrict(id)}>
                    <span>{label}</span>
                    {level ? (
                      <span className={styles.result} data-level={level}>
                        <strong>תגבור אזורי {levels[level].label}</strong>
                      </span>
                    ) : (
                      <>
                        {regionalLevels.map((key) => (
                          <strong key={key} data-level={key}>
                            <span className="sr-only">תגבור {levels[key].label} </span>{counts[key]}
                          </strong>
                        ))}
                        <span className={styles.track} aria-hidden="true">
                          {regionalLevels.map((key) => (
                            <span key={key} data-level={key} style={{ width: `${100 * counts[key] / total}%` }} />
                          ))}
                        </span>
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
            <p className={styles.caption}>החלוקה מתייחסת ל־{total} מקצועות בכל מחוז. מספר התקנים ומועדי פתיחתם אינם מפורטים בטבלה.</p>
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
