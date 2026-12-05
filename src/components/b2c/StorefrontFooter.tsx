import { getTranslations } from "next-intl/server";

export async function StorefrontFooter() {
  const t = await getTranslations("footer");
  const year = new Date().getUTCFullYear();

  return (
    <footer className="site-footer">
      <div className="container">
        <p style={{ margin: "0 0 0.35rem" }}>{t("tagline")}</p>
        <p style={{ margin: 0, fontSize: "0.82rem" }}>{t("AllRightsReserved", { year })}</p>
      </div>
    </footer>
  );
}
