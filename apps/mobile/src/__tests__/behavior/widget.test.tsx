/* eslint-disable @typescript-eslint/no-require-imports */
jest.mock("expo-widgets", () => ({ createWidget: (_name: string, fn: unknown) => fn }));
// Expo'nun paketlediği widget işlevini yerel görünümler yerine metin toplayıcıyla çalıştır.
function widget(source: string) {
  const { runInNewContext } = require("node:vm");
  const labels = ["Row", "Column", "Text", "Spacer", "VStack", "HStack"];
  const modifiers = [
    "background",
    "fillMaxSize",
    "fillMaxWidth",
    "paddingAll",
    "width",
    "containerBackground",
    "font",
    "foregroundStyle",
    "frame",
    "lineLimit",
    "padding",
    "widgetURL",
  ];
  const jsx = (_: string, props: { children: unknown }) => props.children;
  const runtime = Object.fromEntries([...labels.map((k) => [k, k]), ...modifiers.map((k) => [k, () => null])]);
  const current = Array.from({ length: 6 }, (_, i) => ({ id: String(i), title: "Başlık" + i, detail: "A" }));
  const upcoming = [{ id: "7", title: "Yakında", detail: "B" }];
  const strings = { empty: "Boş", signedOut: "Oturum aç", current: "Devam", upcoming: "Takvim" };
  return (widgetFamily: string, signedIn = true, rows = current, next = upcoming) => {
    const props = { signedIn, current: rows, upcoming: next, strings };
    const tree: unknown[] = runInNewContext(
      "(" + source + ")(props,environment)",
      { ...runtime, _jsx: jsx, _jsxs: jsx, props, environment: { widgetFamily } },
      { timeout: 1000 },
    );
    return [tree].flat(Infinity).filter((x): x is string => typeof x === "string");
  };
}
it("widgets/momenta-widget.android · Android çıkışta veriyi gizler ve en çok üç öğe gösterir", async () => {
  const M = require("@/widgets/momenta-widget.android");
  const view = widget(M.default);
  expect(view("android", false)).toEqual(["MOMENTA", "Oturum aç"]);
  expect(view("android", true, [], [])).toContain("Boş");
  expect(view("android", true, [])).toContain("Yakında");
  expect(view("android")).toContain("Başlık2");
  expect(view("android")).not.toContain("Başlık3");
  expect(view("android")).not.toContain("Yakında");
});
it("widgets/momenta-widget.ios · iOS boyuta göre satır sayısını değiştirir ve çıkışta kişisel içerik kaybolur", async () => {
  const M = require("@/widgets/momenta-widget.ios");
  const view = widget(M.default);
  for (const [size, n] of [
    ["systemSmall", 1],
    ["systemMedium", 3],
    ["systemLarge", 4],
  ] as const) {
    const rows = view(size);
    expect(rows.filter((v) => v.startsWith("Başlık"))).toHaveLength(n);
    expect(rows.includes("Yakında")).toBe(n === 4);
    expect(view(size, false)).toEqual(["MOMENTA", "Oturum aç"]);
  }
});
