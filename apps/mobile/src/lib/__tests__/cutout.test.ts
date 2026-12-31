import { t } from "@/lib/i18n";

const mockCut = jest.fn();
const mockFiles = new Map<string, string>();
jest.mock("expo", () => ({
  ...jest.requireActual("expo"),
  requireOptionalNativeModule: (name: string) =>
    name === "MomentaCutout" ? { supported: true, cut: (uri: string) => mockCut(uri) } : null,
}));
jest.mock("expo-file-system", () => {
  const join = (parts: unknown[]) =>
    parts.map((p) => (typeof p === "string" ? p : (p as { uri: string }).uri)).join("/");
  class File {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = join(parts);
    }
    get name() {
      return this.uri.split("/").pop()!;
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    delete() {
      mockFiles.delete(this.uri);
    }
    async move(to: File) {
      mockFiles.set(to.uri, this.uri);
    }
  }
  class Directory extends File {
    get exists() {
      return [...mockFiles.keys()].some((k) => k.startsWith(`${this.uri}/`));
    }
    create() {}
    delete() {
      for (const k of mockFiles.keys()) if (k.startsWith(`${this.uri}/`)) mockFiles.delete(k);
    }
    list() {
      return [...mockFiles.keys()].filter((k) => k.startsWith(`${this.uri}/`)).map((k) => new File(k));
    }
  }
  return { File, Directory, Paths: { document: "doc" } };
});

// eslint-disable-next-line import/first
import { clearCutouts, cutOut, deleteCutout, listCutouts, MAX_CUTOUTS, parseCutouts } from "@/lib/cutout";

beforeEach(() => {
  mockFiles.clear();
  mockCut.mockReset().mockResolvedValue({ plain: "tmp/a.png", outlined: "tmp/b.png", width: 300, height: 200 });
});
afterEach(() => jest.restoreAllMocks());

it("kesilen fotoğraf hesaba ayrı saklanır, listelenir, silinir", async () => {
  const made = await cutOut("me", "file:///foto.jpg");
  expect(mockCut).toHaveBeenCalledWith("file:///foto.jpg");
  expect(made.aspect).toBe(1.5);
  expect(await listCutouts("me")).toEqual([made]);
  expect(await listCutouts("baska")).toEqual([]);
  await deleteCutout("me", made.id);
  expect(await listCutouts("me")).toEqual([]);
});

it("sınır aşılınca en eskisi silinir; hesap silinince hepsi gider", async () => {
  let now = 1000;
  jest.spyOn(Date, "now").mockImplementation(() => ++now);
  const first = await cutOut("me", "f");
  for (let i = 0; i < MAX_CUTOUTS; i++) await cutOut("me", "f");
  const list = await listCutouts("me");
  expect(list).toHaveLength(MAX_CUTOUTS);
  expect(list.some((c) => c.id === first.id)).toBe(false);
  await clearCutouts("me");
  expect(mockFiles.size).toBe(0);
});

it("eksik ya da yabancı dosya listeye girmez", () => {
  expect(
    parseCutouts([
      { name: "5-1000.p.png", uri: "x" },
      { name: "not.txt", uri: "y" },
    ]),
  ).toEqual([]);
});

it.each([
  ["ERR_CUTOUT_NO_SUBJECT", "cutout.noSubject"],
  ["ERR_CUTOUT_DOWNLOADING", "cutout.downloading"],
  ["ERR_BASKA", "cutout.failed"],
] as const)("%s anlaşılır söylenir", async (code, key) => {
  mockCut.mockRejectedValue(Object.assign(new Error("x"), { code }));
  await expect(cutOut("me", "f")).rejects.toThrow(t(key));
});
