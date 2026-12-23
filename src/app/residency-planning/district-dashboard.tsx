"use client";

import { useRef, useState } from "react";
import { ProductIcon } from "@/components/ui/product-icon";
import { DistrictIcon } from "./district-icon";
import {
  baskets, districts, reinforcementCount, specialties,
  type District, type Specialty,
} from "./planning";
import styles from "./planning.module.css";

const statuses = [
  { reinforce: true, label: "נדרש חיזוק אזורי" },
  { reinforce: false, label: "האיוש תואם ליעד" },
];
const groups = [
  {
    key: "A",
    label: `גידול ארצי ${baskets.A.growth}`,
    explanation: "המטרה היא להגדיל בקצב מהיר יחסית את מספר המומחים בתחומים האלה בארץ. במחוז הזה זוהה גם צורך בחיזוק, ולכן ייתכן שייפתחו בו מקומות התמחות נוספים.",
  },
  {
    key: "B",
    label: `גידול ארצי ${baskets.B.growth}`,
    explanation: "התכנון הוא להגדיל בהדרגה את מספר המומחים בתחומים האלה בארץ. מאחר שבמחוז הזה זוהה צורך בחיזוק, חלק מההשקעה בהכשרת מתמחים עשוי להתמקד בו.",
  },
  {
    key: "C",
    label: `גידול ארצי ${baskets.C.growth}`,
    explanation: "התכנון הארצי הוא להרחיב את התחומים האלה באופן מדוד, בהתאם לצורך. גם אם מספר המומחים בארץ יגדל מעט, ייתכן שיתווספו מקומות התמחות במחוז הזה כדי לצמצם פערים מקומיים.",
  },
  {
    key: "target",
    label: "האיוש תואם ליעד",
    explanation: "לפי התכנון, היקף האיוש בתחום מתאים ליעד ביחס לגודל האוכלוסייה במחוז. משרד הבריאות עשוי לתת עדיפות להשקעה בתחומים אחרים במחוז שבהם נדרש חיזוק. גם בתחום הזה ייתכן שייפתחו מקומות התמחות נוספים.",
  },
] as const;
const alphabetical = [...specialties].sort((a, b) => a.name.localeCompare(b.name, "he"));

export function DistrictDashboard() {
  const [district, setDistrict] = useState<District>("north");
  const [reinforce, setReinforce] = useState(true);
  const [selected, setSelected] = useState<Specialty | null>(null);
  const [explanation, setExplanation] = useState<(typeof groups)[number]["key"] | null>(null);
  const comparison = useRef<HTMLElement>(null);
  const location = districts.find(({ id }) => id === district)!.location;
  const total = specialties.length;
  const count = (id: District, needsSupport: boolean) =>
    needsSupport ? reinforcementCount(id) : total - reinforcementCount(id);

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
            <span>{label}</span>
            <DistrictIcon district={id} />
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
          <h3 className={styles.support}>נדרש חיזוק אזורי <span>{reinforcementCount(district)}</span></h3>
          {groups.map(({ key, label, explanation: text }) => {
            const onTarget = key === "target";
            const items = alphabetical.filter(({ byDistrict }) => {
              const code = byDistrict[district];
              return onTarget ? !baskets[code].reinforce : code === key;
            });
            if (!items.length) return null;
            const open = explanation === key;
            const Heading = onTarget ? "h3" : "h4";
            return (
              <div key={key} className={styles.group} data-target={onTarget}>
                <Heading>
                  {!onTarget && <ProductIcon name="trend" width={18} height={18} />}
                  {label}
                  {onTarget && <span>{items.length}</span>}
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
                </Heading>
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
          <div className={styles.picker}>
            <select aria-label="בחירת תחום להשוואה" value={selected?.name ?? ""}
              onChange={(event) => compare(alphabetical.find(({ name }) => name === event.target.value) ?? null)}>
              <option value="">כל תחומי ההתמחות</option>
              {alphabetical.map(({ name }) => <option key={name}>{name}</option>)}
            </select>
          </div>

          {!selected && (
            <div className={styles.statuses} role="group" aria-label="מצב האיוש להשוואה">
              {statuses.map((status) => (
                <button type="button" key={status.label} aria-pressed={reinforce === status.reinforce}
                  onClick={() => setReinforce(status.reinforce)}>
                  {status.label}
                </button>
              ))}
            </div>
          )}
          <div aria-live="polite" aria-atomic="true">
            <p className={styles.question}>
              {selected ? "מה מצב האיוש בכל מחוז?" :
                reinforce ? `בכמה מתוך ${total} תחומים נדרש חיזוק אזורי?` :
                  `בכמה מתוך ${total} תחומים האיוש תואם ליעד?`}
            </p>
            <div className={styles.chart}>
              {districts.map(({ id, label }) => {
                const basket = selected && baskets[selected.byDistrict[id]];
                const value = count(id, reinforce);
                return (
                  <button key={id} type="button" aria-pressed={district === id}
                    onClick={() => changeDistrict(id)}>
                    <span>{label}</span>
                    {basket ? (
                      <span className={styles.result} data-reinforce={basket.reinforce}>
                        <strong>{basket.reinforce ? "נדרש חיזוק" : "איוש תואם ליעד"}</strong>
                        <small>גידול ארצי {basket.growth}</small>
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
            <p className={styles.caption}>כל פס מציג את מספר התחומים בקבוצה שבחרתם. טבלת התכנון אינה מפרטת כמה תקנים ייפתחו ומתי.</p>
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
