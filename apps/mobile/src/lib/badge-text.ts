import { editionOf, type Badge } from "@/lib/badges";
import { t } from "@/lib/i18n";

export const badgeName = (b: Badge) => t(`badges.names.${editionOf(b.year)}.${b.group}.l${b.level}`);
/** "20 kitap" */
export const badgeNeed = (b: Badge) => t(`badges.need.${b.group}`, { count: b.need });
