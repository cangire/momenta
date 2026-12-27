import type { LibraryEntry } from "@momenta/shared";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactElement } from "react";

import type { ActionItem } from "@/components/action-menu";
import { useMediaMenu, type MediaMenuTarget } from "@/components/media-menu";
import { t } from "@/lib/i18n";
import { getAiring, getLibraryEntry, removeLibraryEntry, saveLibraryEntry } from "@/lib/library";
import { notSuggest } from "@/lib/not-suggested";

jest.mock("@/components/action-menu", () => ({ ActionMenu: () => null }));
jest.mock("@/components/add-to-list-button", () => ({ ListPickerSheet: () => null }));
jest.mock("@/lib/haptics", () => ({ tap: jest.fn() }));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/not-suggested", () => ({ notSuggest: jest.fn(() => Promise.resolve()) }));
jest.mock("@/lib/library", () => ({
  getAiring: jest.fn(() => Promise.resolve(false)),
  getLibraryEntry: jest.fn(),
  saveLibraryEntry: jest.fn(() => Promise.resolve()),
  removeLibraryEntry: jest.fn(() => Promise.resolve()),
}));
let mockUserId: string | undefined = "me";
jest.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ session: mockUserId ? { user: { id: mockUserId } } : null }),
}));

const movie: MediaMenuTarget = { id: "m1", type: "movie", title: "Film" };
const channel: MediaMenuTarget = { id: "y1", type: "youtube", title: "Kanal", ytKind: "channel" };
const entry = (p: Partial<LibraryEntry>) => ({ status: "planned", owned: false, rating: null, ...p }) as LibraryEntry;

/** Menüdeki öğeler (ActionMenu'ye verilen `items`). */
const itemsOf = (menu: ReactElement) =>
  ((menu.props as { children: ReactElement[] }).children[0].props as { items: ActionItem[] }).items;

async function openWith(target: MediaMenuTarget, current: LibraryEntry | null, extra?: ActionItem[]) {
  jest.mocked(getLibraryEntry).mockResolvedValue(current);
  const hook = await renderHook(() => useMediaMenu());
  await act(() => hook.result.current.open(target, extra));
  // Kayıt okununca durum güncellenir; seçili durum ✓ ile görünür.
  await waitFor(() => expect(getLibraryEntry).toHaveBeenCalledWith("me", target.id));
  await act(async () => {});
  return { hook, items: () => itemsOf(hook.result.current.menu) };
}

const labels = (items: ActionItem[]) => items.map((i) => i.label);
const selected = (items: ActionItem[]) => items.filter((i) => i.icon === "checkmark-circle").map((i) => i.label);

beforeEach(() => {
  jest.clearAllMocks();
  mockUserId = "me";
});

describe("useMediaMenu", () => {
  it("sezonu süren dizide İzledim yerine Bıraktım, bir kez", async () => {
    const show: MediaMenuTarget = { id: "d1", type: "tv", title: "Dizi" };
    jest.mocked(getAiring).mockResolvedValueOnce(true);
    const { items } = await openWith(show, entry({ status: "in_progress" }));
    expect(labels(items()).slice(0, 4)).toEqual([
      "İzleyeceğim",
      "İzliyorum",
      t("libraryControls.dropped"),
      t("addToList.title"),
    ]);
    const done = await openWith(show, entry({ status: "in_progress" }));
    expect(labels(done.items())).toContain("İzledim");
  });

  it("Bunu bana önerme yalnızca öneri ekranlarında çıkar", async () => {
    const { items } = await openWith(movie, null);
    expect(labels(items())).not.toContain(t("notSuggested.action"));
    const hook = await renderHook(() => useMediaMenu(undefined, { suggested: true }));
    await act(async () => hook.result.current.open(movie));
    const item = itemsOf(hook.result.current.menu).find((i) => i.label === t("notSuggested.action"));
    await act(async () => item!.onPress());
    expect(notSuggest).toHaveBeenCalledWith("me", { id: "m1", title: "Film" });
  });

  it("kütüphanede yoksa: üç durum, Listeye ekle; çıkar ve Bıraktım yok", async () => {
    const { items } = await openWith(movie, null);
    expect(labels(items())).toEqual(["İzleyeceğim", "İzliyorum", "İzledim", t("addToList.title")]);
    expect(selected(items())).toEqual([]);
  });

  it("devam ediyorsa: seçili ✓, Bıraktım ve Kütüphaneden çıkar görünür", async () => {
    const { items } = await openWith(movie, entry({ status: "in_progress" }));
    expect(selected(items())).toEqual(["İzliyorum"]);
    expect(labels(items())).toEqual([
      "İzleyeceğim",
      "İzliyorum",
      "İzledim",
      t("libraryControls.markDropped"),
      t("addToList.title"),
      t("libraryControls.removeFromLibrary"),
    ]);
    expect(items().at(-1)?.destructive).toBe(true);
  });

  it("YouTube kanalı: yalnızca takip durumları, Bıraktım yok", async () => {
    const { items } = await openWith(channel, entry({ status: "in_progress" }));
    expect(labels(items())).toEqual([
      "Takip etmek istiyorum",
      "Takip ediyorum",
      t("addToList.title"),
      t("libraryControls.removeFromLibrary"),
    ]);
  });

  it("ekrana özgü ek seçenekler en sona eklenir", async () => {
    const extra: ActionItem = { label: "Seç", icon: "checkbox-outline", onPress: jest.fn() };
    const { items } = await openWith(movie, null, [extra]);
    expect(items().at(-1)).toBe(extra);
  });

  it("seçili olmayan duruma basmak kaydeder; istek listesinde puan silinir, diğerinde korunur", async () => {
    const { items } = await openWith(movie, entry({ status: "in_progress", rating: 8 }));
    await act(() => items()[0].onPress());
    expect(saveLibraryEntry).toHaveBeenLastCalledWith("me", "m1", { status: "planned", rating: null });
    await act(() => items()[2].onPress());
    expect(saveLibraryEntry).toHaveBeenLastCalledWith("me", "m1", { status: "completed", rating: 8 });
  });

  it("seçili duruma tekrar basmak kaydı kaldırır", async () => {
    const { items } = await openWith(movie, entry({ status: "completed" }));
    await act(() => items()[2].onPress());
    expect(removeLibraryEntry).toHaveBeenCalledWith("me", "m1");
    expect(saveLibraryEntry).not.toHaveBeenCalled();
  });

  it("sahip olunan içerikte seçili duruma basmak 'sırada'ya döndürür", async () => {
    const { items } = await openWith(movie, entry({ status: "completed", owned: true }));
    await act(() => items()[2].onPress());
    expect(saveLibraryEntry).toHaveBeenCalledWith("me", "m1", { status: "planned", rating: null });
    expect(removeLibraryEntry).not.toHaveBeenCalled();
  });

  it("oturum yoksa menü açılmaz", async () => {
    mockUserId = undefined;
    const { result } = await renderHook(() => useMediaMenu());
    await act(() => result.current.open(movie));
    expect(getLibraryEntry).not.toHaveBeenCalled();
    expect(itemsOf(result.current.menu)).toEqual([]);
  });
});
