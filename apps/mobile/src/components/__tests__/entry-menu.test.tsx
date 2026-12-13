import type { Creation, Meme } from "@momenta/shared";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import type { ReactElement } from "react";

import type { ActionItem } from "@/components/action-menu";
import { useEntryMenu, type MenuTarget } from "@/components/entry-menu";
import { getPinnedCreation, setPinnedCreation } from "@/lib/community";
import { t } from "@/lib/i18n";
import { isMemeStarred } from "@/lib/memes";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/components/action-menu", () => ({ ActionMenu: () => null }));
jest.mock("@/components/community-tile", () => ({}));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/haptics", () => ({ tap: jest.fn() }));
jest.mock("@/lib/share", () => ({ shareLink: jest.fn() }));
jest.mock("@/lib/community", () => ({
  getPinnedCreation: jest.fn(),
  setPinnedCreation: jest.fn(() => Promise.resolve()),
  deleteCreation: jest.fn(() => Promise.resolve()),
}));
jest.mock("@/lib/memes", () => ({
  ...jest.requireActual("@/lib/memes"),
  isMemeStarred: jest.fn(),
  setMemeStar: jest.fn(() => Promise.resolve()),
  deleteMeme: jest.fn(() => Promise.resolve()),
}));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "me" } } }) }));

const user = (id: string) => ({ id, username: id, displayName: null }) as Creation["user"];
const creation = (owner: string) => ({ id: "c1", title: "Eser", user: user(owner) }) as Creation;
const meme = (owner: string, p: Partial<Meme> = {}) =>
  ({ id: "x1", user: user(owner), media: null, topText: "Üst", bottomText: null, ...p }) as Meme;

const itemsOf = (menu: ReactElement) => (menu.props as { items: ActionItem[] }).items;
const labels = (items: ActionItem[]) => items.map((i) => i.label);

async function openWith(target: MenuTarget) {
  const hook = await renderHook(() => useEntryMenu());
  await act(() => hook.result.current.open(target));
  await act(async () => {});
  return () => itemsOf(hook.result.current.menu);
}

beforeEach(() => jest.clearAllMocks());

describe("useEntryMenu: eser", () => {
  it("başkasının eserinde yalnızca Paylaş", async () => {
    const items = await openWith({ kind: "creation", c: creation("other") });
    expect(labels(items())).toEqual([t("share.action")]);
    expect(getPinnedCreation).not.toHaveBeenCalled();
  });

  it("kendi eserinde: Sabitle, Paylaş, Düzenle, Sil", async () => {
    jest.mocked(getPinnedCreation).mockResolvedValue(null);
    const items = await openWith({ kind: "creation", c: creation("me") });
    expect(labels(items())).toEqual([t("creationDetail.pin"), t("share.action"), t("common.edit"), t("common.delete")]);
    expect(items().at(-1)?.destructive).toBe(true);
  });

  it("sabitli kendi eserinde Kaldır; basınca sabitleme silinir", async () => {
    jest.mocked(getPinnedCreation).mockResolvedValue("c1");
    const items = await openWith({ kind: "creation", c: creation("me") });
    await waitFor(() => expect(items()[0].label).toBe(t("creationDetail.unpin")));
    await act(() => items()[0].onPress());
    expect(setPinnedCreation).toHaveBeenCalledWith("me", null);
  });

  it("sabitli değilken basınca bu eser sabitlenir", async () => {
    jest.mocked(getPinnedCreation).mockResolvedValue("baska");
    const items = await openWith({ kind: "creation", c: creation("me") });
    await act(() => items()[0].onPress());
    expect(setPinnedCreation).toHaveBeenCalledWith("me", "c1");
  });
});

describe("useEntryMenu: anlık / kesit", () => {
  it("başkasının anlığında: Yıldızla, Sen de yap, Paylaş", async () => {
    jest.mocked(isMemeStarred).mockResolvedValue(false);
    const items = await openWith({ kind: "meme", m: meme("other"), single: true });
    expect(labels(items())).toEqual([t("memeDetail.star"), t("memeDetail.makeYours"), t("share.action")]);
  });

  it("KLIPY GIF'inden yapılmış anlıkta Sen de yap aynı GIF'le açılır", async () => {
    jest.mocked(isMemeStarred).mockResolvedValue(false);
    const gif = "https://static.klipy.com/ii/abc/1.gif";
    const items = await openWith({
      kind: "meme",
      m: meme("other", { scene: "klipy:dance", imageUrl: gif, aspect: 1.25 }),
      single: true,
    });
    await act(() => items()[1].onPress());
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/meme-new",
      params: { gifSlug: "dance", gifUrl: gif, gifAspect: "1.25", gifQuery: "" },
    });
  });

  it("KLIPY olmayan anlıkta GIF parametresi yok", async () => {
    jest.mocked(isMemeStarred).mockResolvedValue(false);
    const items = await openWith({ kind: "meme", m: meme("other", { imageUrl: "https://x/y.jpg" }), single: true });
    await act(() => items()[1].onPress());
    expect(router.push).toHaveBeenCalledWith({ pathname: "/meme-new", params: {} });
  });

  it("yıldızlıysa seçili görünür", async () => {
    jest.mocked(isMemeStarred).mockResolvedValue(true);
    const items = await openWith({ kind: "meme", m: meme("other"), single: true });
    await waitFor(() => expect(items()[0]).toMatchObject({ label: t("memeDetail.starred"), icon: "star" }));
  });

  it("kendi tek paylaşımında Düzenle ve Sil de var", async () => {
    jest.mocked(isMemeStarred).mockResolvedValue(false);
    const items = await openWith({ kind: "meme", m: meme("me"), single: true });
    expect(labels(items()).slice(3)).toEqual([t("common.edit"), t("common.delete")]);
  });

  it("aynı sahneden birden çok paylaşım varsa silme menüde yok (sayfadan)", async () => {
    jest.mocked(isMemeStarred).mockResolvedValue(false);
    const items = await openWith({ kind: "meme", m: meme("me"), single: false });
    expect(labels(items()).slice(3)).toEqual([t("common.edit")]);
  });
});
