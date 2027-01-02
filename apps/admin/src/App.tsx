import { LogoLockup } from "@kummie/brand/react";
import type { Staff } from "@kummie/contracts";
import { translator, type Locale, type MessageKey } from "@kummie/i18n";
import { useEffect, useMemo, useState } from "react";
import { Catalogue, useProductStats } from "./Catalogue";
import { CompanySettings } from "./CompanySettings";
import { AdminProvider, api, useAdmin } from "./context";
import { OrderDetailView, Orders } from "./Orders";
import { ProductEditor } from "./ProductEditor";
import { Reports } from "./Reports";
import { Batches } from "./Batches";
import { ClubDrops } from "./ClubDrops";
import { Tombolas } from "./Tombolas";
import { PromoCodes } from "./PromoCodes";
import { Articles } from "./Articles";
import { Deliveries } from "./Deliveries";
import { Groups } from "./Groups";
import { HomeSettings } from "./HomeSettings";
import { Calendar } from "./Calendar";
import { Interactive } from "./Interactive";
import { Concerts } from "./Concerts";
import { Complaints } from "./Complaints";
import { Hub } from "./Hub";
import { Ratings } from "./Ratings";
import { Referrals } from "./Referrals";
import { NapReminderBanner, SalesReadiness } from "./SalesReadiness";
import { SignIn } from "./SignIn";

type Section =
  | "dashboard"
  | "catalog"
  | "company"
  | "orders"
  | "deliveries"
  | "complaints"
  | "ratings"
  | "referrals"
  | "clubDrops"
  | "tombola"
  | "promo"
  | "home"
  | "articles"
  | "groups"
  | "calendar"
  | "concerts"
  | "interactive"
  | "reports"
  | "sales"
  | "batches"
  | "hub";

const NAV: { id: Section; label: MessageKey; roles?: Staff["role"][] }[] = [
  { id: "dashboard", label: "admin.dashboard" },
  { id: "catalog", label: "admin.catalog", roles: ["admin", "content"] },
  { id: "home", label: "admin.home", roles: ["admin", "content"] },
  { id: "articles", label: "admin.articles", roles: ["admin", "content"] },
  { id: "groups", label: "admin.groups", roles: ["admin", "content"] },
  { id: "calendar", label: "admin.calendar", roles: ["admin", "content"] },
  { id: "concerts", label: "admin.concerts", roles: ["admin", "content"] },
  { id: "interactive", label: "admin.interactive", roles: ["admin", "content"] },
  { id: "orders", label: "admin.orders" },
  { id: "deliveries", label: "admin.deliveries", roles: ["admin", "hub"] },
  { id: "complaints", label: "admin.complaints", roles: ["admin"] },
  { id: "ratings", label: "admin.ratings", roles: ["admin"] },
  { id: "referrals", label: "admin.referrals", roles: ["admin"] },
  { id: "clubDrops", label: "admin.clubDrops", roles: ["admin"] },
  { id: "tombola", label: "admin.tombola", roles: ["admin"] },
  { id: "promo", label: "admin.promo", roles: ["admin"] },
  { id: "reports", label: "admin.reports", roles: ["admin"] },
  { id: "batches", label: "admin.batches", roles: ["admin", "content"] },
  { id: "hub", label: "admin.hub", roles: ["admin", "hub"] },
  { id: "company", label: "admin.company", roles: ["admin"] },
  { id: "sales", label: "admin.gate", roles: ["admin"] },
];

/**
 * KUMMIE admin: staff sign-in with mandatory 2FA, then the dashboard, catalogue editor and company
 * settings and orders. Batches and the hub arrive in M2.
 */
export function App() {
  const [locale, setLocale] = useState<Locale>("bg");
  const [staff, setStaff] = useState<Staff | null | undefined>(undefined);
  const t = useMemo(() => translator(locale), [locale]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    api.me().then(setStaff, () => setStaff(null));
  }, []);

  const langButton = (
    <button type="button" className="link-button" onClick={() => setLocale(locale === "bg" ? "en" : "bg")}>
      {t("langSwitch")}
    </button>
  );

  if (staff === undefined) return <p className="loading">{t("admin.loading")}</p>;

  if (staff === null) {
    return (
      <main className="signin">
        <div className="signin__brand">
          <LogoLockup size={40} />
        </div>
        <SignIn t={t} onSignedIn={setStaff} />
        <div className="signin__lang">{langButton}</div>
      </main>
    );
  }

  return (
    <AdminProvider value={{ locale, t, staff }}>
      <Shell langButton={langButton} onSignOut={() => api.logout().finally(() => setStaff(null))} />
    </AdminProvider>
  );
}

function Shell({ langButton, onSignOut }: { langButton: React.ReactNode; onSignOut: () => void }) {
  const { t, staff } = useAdmin();
  const [section, setSection] = useState<Section>("dashboard");
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [openOrder, setOpenOrder] = useState<string | null>(null);
  const visible = NAV.filter((n) => !n.roles || n.roles.includes(staff.role));
  const current = NAV.find((n) => n.id === section) ?? NAV[0];

  return (
    <div className="shell">
      <aside className="sidebar">
        <LogoLockup size={22} tagline={false} />
        <nav aria-label={t("admin.title")}>
          <ul>
            {visible.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  aria-current={section === n.id ? "page" : undefined}
                  onClick={() => {
                    setSection(n.id);
                    setEditing(null);
                    setOpenOrder(null);
                  }}
                >
                  {t(n.label)}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <p className="sidebar__who">{t("admin.signedInAs", { name: staff.name })}</p>
      </aside>
      <main className="content">
        <header className="content__header">
          <h1>
            {editing
              ? editing === "new"
                ? t("admin.newProduct")
                : t("admin.catalog")
              : t(current?.label ?? "admin.dashboard")}
          </h1>
          <div className="content__tools">
            {langButton}
            <button type="button" className="btn btn--secondary" onClick={onSignOut}>
              {t("admin.signOut")}
            </button>
          </div>
        </header>
        {section === "dashboard" ? <NapReminderBanner /> : null}
        {section === "dashboard" ? <Dashboard /> : null}
        {section === "catalog" && !editing ? <Catalogue onOpen={setEditing} /> : null}
        {section === "catalog" && editing ? (
          <ProductEditor id={editing} onClose={() => setEditing(null)} onCreated={setEditing} />
        ) : null}
        {section === "company" ? <CompanySettings /> : null}
        {section === "reports" ? <Reports /> : null}
        {section === "sales" ? <SalesReadiness /> : null}
        {section === "orders" && !openOrder ? <Orders onOpen={setOpenOrder} /> : null}
        {section === "orders" && openOrder ? (
          <OrderDetailView id={openOrder} onClose={() => setOpenOrder(null)} />
        ) : null}
        {section === "deliveries" ? (
          <Deliveries
            onOpenOrder={
              staff.role === "admin"
                ? (id) => {
                    setSection("orders");
                    setOpenOrder(id);
                  }
                : null
            }
          />
        ) : null}
        {section === "batches" ? <Batches /> : null}
        {section === "hub" ? <Hub /> : null}
        {section === "complaints" ? <Complaints /> : null}
        {section === "ratings" ? <Ratings /> : null}
        {section === "referrals" ? <Referrals /> : null}
        {section === "clubDrops" ? <ClubDrops /> : null}
        {section === "tombola" ? <Tombolas /> : null}
        {section === "promo" ? <PromoCodes /> : null}
        {section === "home" ? <HomeSettings /> : null}
        {section === "articles" ? <Articles /> : null}
        {section === "groups" ? <Groups /> : null}
        {section === "calendar" ? <Calendar /> : null}
        {section === "concerts" ? <Concerts /> : null}
        {section === "interactive" ? <Interactive /> : null}
      </main>
    </div>
  );
}

function Dashboard() {
  const { t, staff } = useAdmin();
  const stats = useProductStats();
  if (staff.role === "hub") return <Hub />;
  return (
    <div className="stats">
      {(
        [
          ["admin.stats.published", stats?.published],
          ["admin.stats.drafts", stats?.drafts],
          ["admin.stats.blocked", stats?.blocked],
        ] as const
      ).map(([label, value]) => (
        <div className="stat" key={label}>
          <span className="stat__value">{value ?? "â€¦"}</span>
          <span className="stat__label">{t(label)}</span>
        </div>
      ))}
    </div>
  );
}
