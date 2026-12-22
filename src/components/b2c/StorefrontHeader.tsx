import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { StorefrontNav, type StorefrontNavItem } from "./StorefrontNav";

export async function StorefrontHeader() {
  const t = await getTranslations("nav");

  const items: StorefrontNavItem[] = [
    { href: "/destinations", label: t("destinations") },
    { href: "/packages", label: t("packages") },
    { href: "/blog", label: t("blog") },
    { href: "/bookings/lookup", label: t("findBooking") },
    { href: "/account", label: t("account") },
  ];

  return (
    <header className="site-header">
      <div className="container site-header-inner">
        <Link href="/" className="brand-mark">
          {t("brand")}
        </Link>
        <StorefrontNav
          items={items}
          menuLabel={t("menu")}
          closeMenuLabel={t("closeMenu")}
        />
      </div>
    </header>
  );
}
