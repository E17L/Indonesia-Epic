import { getTranslations } from "next-intl/server";
import type { CmsPromotion } from "@/server/cms/types";
import { OffersCarousel } from "./OffersCarousel";

export async function PromotionsSection({ promotions }: { promotions: CmsPromotion[] }) {
  if (promotions.length === 0) return null;

  const t = await getTranslations("home");

  return (
    <OffersCarousel
      heading={t("promotionsTitle")}
      prevLabel={t("offersPrev")}
      nextLabel={t("offersNext")}
      promotions={promotions}
    />
  );
}
