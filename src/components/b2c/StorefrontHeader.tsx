import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LocaleSwitcher } from "./LocaleSwitcher";

export async function StorefrontHeader() {
  const t = await getTranslations("nav");

  return (
    <header className="site-header">
      <div className="container site-header-inner">
        <Link href="/" className="brand-mark">
          {t("brand")}
        </Link>
        <nav className="nav-links" aria-label="Main">
          <Link href="/destinations" className="nav-link">
            {t("destinations")}
          </Link>
          <Link href="/packages" className="nav-link">
            {t("packages")}
          </Link>
          <Link href="/blog" className="nav-link">
            {t("blog")}
          </Link>
          <Link href="/bookings/lookup" className="nav-link">
            {t("findBooking")}
          </Link>
          <Link href="/account" className="nav-link">
            {t("account")}
          </Link>
          <LocaleSwitcher />
        </nav>
      </div>
    </header>
  );
}
