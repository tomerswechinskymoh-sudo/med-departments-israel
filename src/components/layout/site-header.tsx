import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { SiteBrand } from "./site-brand";
import { ApprovedBrand } from "./approved-brand";
import { PublicNavigation } from "./public-navigation";
import { LogoutButton } from "./logout-button";
import { getCareerFitVisibility } from "@/server/site-features/visibility";
export async function SiteHeader() {
  const [session, careerFit] = await Promise.all([getSession(), getCareerFitVisibility()]);
  const hasEditorGrant = session ? await prisma.departmentEditorGrant.count({ where: { userId: session.userId, active: true } }) : 0;
  const items = [
    { href: "/departments", label: "חיפוש והשוואת מחלקות" },
    { href: "/residency-planning", label: "תכנון התמחות לפי מחוז" },
    ...(careerFit.enabled ? [{ href: "/career-fit", label: "בחירת התמחות" }] : []),
    { href: "/about", label: "אודות" },
    { href: "/faq", label: "שאלות נפוצות" },
    { href: "/favorites", label: "הרשימה שלי" },
    ...(session
      ? [session.role === "admin"
          ? { href: "/admin", label: "ניהול האתר" }
          : { href: "/dashboard", label: "אזור אישי" }]
      : []),
    ...(hasEditorGrant > 0 ? [{ href: "/my-departments", label: "עריכת המחלקה שלי" }] : []),
    ...(session?.role === "representative"
      ? [{ href: "/representative", label: "אזור נציגים" }]
      : []),
  ];
  return (
    <header className="site-header">
      <div className="header-inner">
        <ApprovedBrand />
        <Link
          href="/"
          className="brand-home"
          aria-label="hitmachut.org — עמוד הבית"
        >
          <SiteBrand />
        </Link>
        <PublicNavigation items={items} />
        <div className="header-account">
          {session ? (
            <LogoutButton />
          ) : (
            <>
              <Link className="button-link secondary" href="/login">
                התחברות
              </Link>
              <Link className="button-link" href="/signup">
                הרשמה
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
