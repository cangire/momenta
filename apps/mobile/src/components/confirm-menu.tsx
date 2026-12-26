import { useState } from "react";

import { ActionMenu, type ActionItem } from "@/components/action-menu";
import { ReactionPicker, WhoReacted, type ReactionPick, type ReactionWho } from "@/components/message-reactions";
import { t } from "@/lib/i18n";

/** Onay isteyen tek işlem (sil, ayrıl): menüde bir satır, dokununca sonucu anlatan ikinci adım. */
export interface ConfirmAction {
  label: string;
  icon: ActionItem["icon"];
  /** İkinci adımda: ne olacağı ve onay düğmesinin yazısı. */
  warning: string;
  confirm: string;
  /** İşlem başarısız olursa gösterilir. */
  failed: string;
  run: () => Promise<void>;
}

/**
 * Basılı tutunca açılan, onaylı menü. Sistem Alert'i web'de çalışmadığı için onay da aynı alt pencerede sorulur.
 * `open(başlık, işlem, …)` ile açılır; `menu` öğesi ekrana konur.
 */
export function useConfirmMenu() {
  const [state, setState] = useState<{
    title: string;
    message?: string;
    items: ActionItem[];
    reactions?: ReactionPick;
    who?: ReactionWho[];
  } | null>(null);

  /** Doğrudan onay adımı (ekrandaki bir düğmeden). */
  function ask(a: ConfirmAction) {
    const run = () => {
      a.run().catch(() => setState({ title: a.failed, items: [] }));
    };
    setState({
      title: a.label,
      message: a.warning,
      items: [{ label: a.confirm, icon: a.icon, destructive: true, onPress: run }],
    });
  }

  const confirmItem = (a: ConfirmAction): ActionItem => ({
    label: a.label,
    icon: a.icon,
    destructive: true,
    onPress: () => ask(a),
  });

  const open = (title: string, ...actions: ConfirmAction[]) => setState({ title, items: actions.map(confirmItem) });

  const toItem = (a: ConfirmAction | ActionItem) => ("run" in a ? confirmItem(a) : a);

  /** Düz satırlar ve onaylı işlemler bir arada. */
  const openItems = (title: string, items: (ConfirmAction | ActionItem)[]) =>
    setState({ title, items: items.map(toItem) });

  /** Mesaja kim hangi tepkiyi verdi. */
  const openWho = (title: string, who: ReactionWho[], items: ActionItem[]) => setState({ title, who, items });

  /** Mesaja basılı tutunca: üstte tepkiler, altında düz satırlar (yanıtla, şikâyet) ve onaylı işlem (sil). */
  const openMessage = (title: string, reactions: ReactionPick, ...actions: (ConfirmAction | ActionItem)[]) =>
    setState({ title, reactions, items: actions.map(toItem) });

  const menu = state ? (
    <ActionMenu
      title={state.title}
      message={state.message}
      items={state.items}
      header={
        state.reactions ? (
          <ReactionPicker
            options={state.reactions.options}
            mine={state.reactions.mine}
            onPick={(v) => {
              setState(null);
              state.reactions?.onPick(v);
            }}
            onMore={() => {
              setState(null);
              state.reactions?.onMore();
            }}
          />
        ) : state.who ? (
          <WhoReacted who={state.who} />
        ) : null
      }
      onClose={() => setState(null)}
    />
  ) : null;
  return { ask, open, openItems, openMessage, openWho, menu };
}

/** iOS'ta pencere kapanırken klavye açılmaz. */
export const MENU_CLOSE_MS = 350;

/** Menüdeki "Yanıtla"; `run` klavyeyi açmadan önce verilen süre kadar bekler. */
export const replyAction = (run: (wait: number) => void): ActionItem => ({
  label: t("recommendationChat.reply"),
  icon: "arrow-undo-outline",
  onPress: () => run(MENU_CLOSE_MS),
});

/** Kendi mesajını sil (kişi ve grup sohbetinde aynı). */
export const deleteMessageAction = (run: () => Promise<void>): ConfirmAction => ({
  label: t("chatDelete.message"),
  icon: "trash-outline",
  warning: t("chatDelete.messageWarning"),
  confirm: t("chatDelete.confirm"),
  failed: t("chatDelete.failed"),
  run,
});
