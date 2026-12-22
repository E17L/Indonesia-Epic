import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getCurrentUtcYear } from "@/lib/formatters";

export async function StorefrontFooter() {
  const [tFooter, tNav] = await Promise.all([
    getTranslations("footer"),
    getTranslations("nav"),
  ]);
  const year = getCurrentUtcYear();

  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div>
          <span className="footer-accent-bar" aria-hidden="true" />
          <p className="footer-brand">{tNav("brand")}</p>
          <p className="footer-tagline">{tFooter("tagline")}</p>
          <p className="footer-copyright">{tFooter("AllRightsReserved", { year })}</p>
        </div>

        <div>
          <p className="footer-heading">{tFooter("exploreHeading")}</p>
          <nav className="footer-nav" aria-label={tFooter("exploreHeading")}>
            <Link href="/destinations">{tNav("destinations")}</Link>
            <Link href="/packages">{tNav("packages")}</Link>
            <Link href="/blog">{tNav("blog")}</Link>
          </nav>
        </div>

        <div className="footer-callout">
          <p className="footer-callout-title">{tFooter("alreadyBookedTitle")}</p>
          <p className="footer-callout-copy">{tFooter("alreadyBookedBody")}</p>
          <Link href="/bookings/lookup" className="footer-callout-link">
            {tFooter("findBookingCta")}
          </Link>
        </div>
      </div>
    </footer>
  );
}
