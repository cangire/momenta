import { UserListScreen } from "@/components/user-list-screen";
import { markUnblocked } from "@/lib/blocked-store";
import { t } from "@/lib/i18n";
import { listBlocked, unblockUser } from "@/lib/social";

async function unblock(myId: string, userId: string) {
  await unblockUser(myId, userId);
  markUnblocked(userId);
}

/** Engellediklerim: aramada çıkmazlar; engel buradan (ya da profilden) kalkar. */
export default function BlockedScreen() {
  return (
    <UserListScreen
      load={listBlocked}
      hint={t("blocked.hint")}
      empty={t("blocked.empty")}
      action={t("userScreen.unblock")}
      onAction={unblock}
    />
  );
}
