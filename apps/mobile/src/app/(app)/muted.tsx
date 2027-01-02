import { UserListScreen } from "@/components/user-list-screen";
import { t } from "@/lib/i18n";
import { listMuted, unmuteUser } from "@/lib/social";

/** Sessize aldıklarım: paylaşımları akışta ve eser sayfalarında görünmeyenler; buradan sesleri açılır. */
export default function MutedScreen() {
  return (
    <UserListScreen
      load={listMuted}
      hint={t("muted.hint")}
      empty={t("muted.empty")}
      action={t("userScreen.unmute")}
      onAction={unmuteUser}
    />
  );
}
