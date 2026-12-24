import type { Metadata } from "next";
import { PageShell } from "@/components/layout/page-shell";
import { PageIntro } from "@/components/ui/page-intro";
import { ProductIcon } from "@/components/ui/product-icon";
import { DistrictDashboard } from "./district-dashboard";
import styles from "./planning.module.css";

const title = "השפעת שינויים צפויים על ההתמחות | hitmachut.org";
const description = "מבט על תחומי ההתמחות שמשרד הבריאות מתכנן לחזק בכל מחוז ועל תוכניות הליווי למתמחים.";

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, locale: "he_IL", type: "website", images: ["/opengraph-image.png"] },
  twitter: { title, description, card: "summary_large_image", images: ["/opengraph-image.png"] },
  // The review page is shared by direct link only.
  robots: { index: false, follow: false },
};

function ProgramLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M4 4h8M4 4v8M4 4l12 12" />
      </svg>
      <span className="sr-only"> (נפתח בחלון חדש)</span>
    </a>
  );
}

function Programs() {
  return (
    <section id="programs" className={styles.programs} aria-labelledby="programs-title">
      <h2 id="programs-title">תוכניות מצוינות וליווי למתמחות ולמתמחים</h2>
      <p>
        משרד הבריאות ושותפיו מציעים ליווי מקצועי ועזרה במעבר לאזור חדש.
        תנאי ההשתתפות ומועדי ההרשמה עשויים להשתנות, וכדאי לבדוק אותם באתרי התוכניות.
      </p>
      <div className={styles.cards}>
        <article>
          <h3><ProductIcon name="award" />כוכבים לרפואה</h3>
          <p>תוכנית לפיתוח מנהיגות רפואית בנגב ובגליל, עם חונכות אישית, מענקים והכשרה במחקר ובניהול. נדרשת קבלה למחלקה משתתפת ותחילת התמחות בטווח התאריכים שנקבע למחזור.</p>
          <details>
            <summary>מה כללו חמשת המחזורים הראשונים?</summary>
            <ul>
              <li><strong>מחזור א׳</strong> התמקד בפסיכיאטריה ובהרדמה.</li>
              <li><strong>מחזור ב׳</strong> כלל מגוון התמחויות בנגב ובגליל.</li>
              <li><strong>מחזורים ג׳ וד׳</strong> התמקדו בפסיכיאטריה.</li>
              <li><strong>מחזור ה׳</strong> עסק ברפואת ילדים וברפואה פנימית.</li>
            </ul>
            <p>ההרשמה למחזורים אלה הסתיימה. התוכנית פרסמה גם מסלולים ברפואה פיזיקלית ושיקום ובנוירולוגיית ילדים והתפתחות הילד.</p>
          </details>
          <div className={styles.links}>
            <ProgramLink href="https://kohavim-med.co.il/programs/">מחזורים ומסלולים</ProgramLink>
            <ProgramLink href="https://kohavim-med.co.il/admission-requirements/">תנאי קבלה</ProgramLink>
          </div>
        </article>

        <article>
          <h3><ProductIcon name="compass" />עוגן צפון</h3>
          <p>מתלבטים לגבי התמחות בגליל? המיזם מציע היכרות עם מוסדות רפואיים וליווי אישי ומקצועי. אפשר לברר גם על דיור, מסגרות חינוך ותעסוקה לבני ובנות זוג.</p>
          <details>
            <summary>איך משתתפים ביום חשיפה?</summary>
            <p>ימי החשיפה מיועדים בין היתר לסטודנטים ולמתמחים ודורשים הרשמה מראש. באתר המיזם אפשר לבדוק מתי יתקיים המפגש הבא ולמלא שאלון צרכים לליווי אישי.</p>
          </details>
          <div className={styles.links}>
            <ProgramLink href="https://ogenz.co.il/">ימי חשיפה וליווי בצפון</ProgramLink>
          </div>
        </article>

        <article>
          <h3><ProductIcon name="people" />עוגן דרום</h3>
          <p>ליווי אישי לסטודנטים בשנים מתקדמות, לסטאז׳רים, למתמחים ולמשפחותיהם. אפשר להכיר את אפשרויות ההכשרה והעבודה בנגב ולברר על מגורים וחיי קהילה.</p>
          <details>
            <summary>למי מיועד מענק ״נטעים לתקומה״?</summary>
            <p>הקול הקורא פונה לסטודנטים בשנה ו׳, לסטאז׳רים ולמתמחים. בין התנאים נכללים מגורים עם המשפחה בחבל תקומה והשתתפות בקהילת הרופאים המקומית. מועד ההגשה שפורסם הוא 27 בינואר 2027.</p>
          </details>
          <div className={styles.links}>
            <ProgramLink href="https://ogendr.co.il/">ליווי בדרום</ProgramLink>
            <ProgramLink href="https://ogendr.co.il/ads/ההרשמה-בעיצומה-מענק-נטעים-תקומה/">לקול הקורא למענק</ProgramLink>
          </div>
        </article>
      </div>
      <p className={styles.checked}>פרטי התוכניות נבדקו באתרי המיזמים ב־23 בדצמבר 2026.</p>
    </section>
  );
}

export default function ResidencyPlanningPage() {
  return (
    <PageShell className={styles.page}>
      <PageIntro image="people" eyebrow="תכנון ההתמחויות" title="השפעת שינויים צפויים על ההתמחות."
        description="הבחירה במה ואיפה להתמחות היא שלכם. כאן תוכלו לראות באילו תחומים ובאילו מחוזות משרד הבריאות מתכנן להשקיע כדי להגדיל את מספר תקני ההתמחות. השקעת המשאבים עשויה להגדיל את ההיצע באזורים מסוימים ויכולה להוות שיקול חשוב בבחירת תחום ומיקום ההתמחות.">
        <small className={styles.funding}>
          * משרד הבריאות יעביר את המימון לתקני ההתמחות ישירות לבתי החולים. מענקים אישיים למתמחים ניתנים בנפרד במסגרת תוכניות מצוינות ייעודיות של המשרד.
          {" "}<a className={styles.jump} href="#programs">
            לתוכניות הייעודיות למתמחים <span aria-hidden="true">↓</span>
          </a>
        </small>
      </PageIntro>
      <DistrictDashboard />
      <p className={styles.planningNote}>
        החלוקה לשלוש רמות תגבור היא דרך להציג את כיווני התכנון של משרד הבריאות. מספר התקנים שיתווספו בפועל עשוי להשתנות בין מוסדות ומחלקות.
      </p>
      <details className={styles.guide}>
        <summary>איך לקרוא את נתוני התכנון?</summary>
        <p>
          טבלת התכנון של משרד הבריאות מתייחסת ל־25 תחומי התמחות בחמישה אזורים. תל אביב והמרכז מופיעים בה יחד.
          לכל תחום יש שני נתונים שמשלימים זה את זה.
        </p>
        <p>
          <strong>בכל מחוז</strong> המקצועות מחולקים לפי היקף התגבור האזורי הצפוי. לחיצה על סמל המידע לצד כל רמה תפתח הסבר קצר.
          רמת התגבור מתארת את היקף ההשקעה המתוכננת במחוז. היא אינה מעידה על סיכויי הקבלה למחלקה מסוימת.
        </p>
        <p>
          <strong>בהשוואה בין מחוזות</strong> בוחרים מקצוע ורואים איזו רמת תגבור צפויה בכל מחוז.
          ליד שם המקצוע מופיע קצב הגידול הצפוי במספר המומחים בארץ.
          כשהטבלה אינה מבחינה בין גידול מתון לקל, מוצג הניסוח ״מתון או קל״.
        </p>
        <p>התכנון אינו מבטיח פתיחת תקן או קבלה להתמחות. כדי לברר אם יש מקום פנוי ומהם תנאי המיון, כדאי לפנות ישירות למחלקה.</p>
      </details>
      <Programs />
    </PageShell>
  );
}
