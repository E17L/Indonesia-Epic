import { getTranslations } from "next-intl/server";
import { getCurrentUtcYear } from "@/lib/formatters";

export async function StorefrontFooter() {
  const t = await getTranslations("footer");
  const year = getCurrentUtcYear();

  return (
    <footer className="site-footer">
      <div className="container">
        <p className="footer-tagline">{t("tagline")}</p>
        <p className="footer-copyright">{t("AllRightsReserved", { year })}</p>
      </div>
    </footer>
  );
}
