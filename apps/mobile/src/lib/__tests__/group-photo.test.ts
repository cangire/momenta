import { groupPhotoUrl, reportGroupPhoto, setGroupCover, uploadGroupPhoto } from "@/lib/group-photo";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
jest.mock("expo-file-system", () => ({
  File: class {
    bytes = () => Promise.resolve(new Uint8Array([1]));
  },
}));

const BUCKET = "storage:group-photos";
const image = { uri: "file:a.jpg", mimeType: "image/jpeg" };
const steps = () => Array.from({ length: mockDb.count(BUCKET) }, (_, i) => mockDb.call(BUCKET, i).chain[0]);

beforeEach(() => mockDb.reset());

it("bağlantılar tek istekte alınır, süresi dolana kadar yeniden istenmez", async () => {
  mockDb.respond(BUCKET, { data: [{ signedUrl: "https://a" }, { signedUrl: null }] });
  expect(await Promise.all([groupPhotoUrl("g/1"), groupPhotoUrl("g/2"), groupPhotoUrl("g/1")])).toEqual([
    "https://a",
    null,
    "https://a",
  ]);
  expect(await groupPhotoUrl("g/1")).toBe("https://a");
  expect(steps()).toEqual([["createSignedUrls", [["g/1", "g/2"], 3600]]]);
});

it("yeni fotoğraf kaydedilince eskisi silinir", async () => {
  await uploadGroupPhoto("g1", "me", image, "g1/me-1.jpg");
  const path = steps()[0][1][0] as string;
  expect(path).toMatch(/^g1\/me-\d+\.jpg$/);
  expect(mockDb.call("rpc:set_group_photo").first("rpc")).toEqual({ p_group: "g1", p_path: path, p_media: null });
  expect(steps()[1]).toEqual(["remove", [["g1/me-1.jpg"]]]);
});

it("kaydedilemezse yüklenen dosya geri silinir, eskisi kalır", async () => {
  mockDb.respond("rpc:set_group_photo", { error: { message: "not_group_admin" } });
  await expect(uploadGroupPhoto("g1", "me", image, "g1/me-1.jpg")).rejects.toBeTruthy();
  const [upload, ...removed] = steps();
  expect(removed).toEqual([["remove", [[upload[1][0]]]]]);
});

it("eser kapağı ve kaldırma eski dosyayı siler; şikâyet fonksiyonla gider", async () => {
  await setGroupCover("g1", "m1", "g1/me-1.jpg");
  expect(mockDb.call("rpc:set_group_photo").first("rpc")).toEqual({ p_group: "g1", p_path: null, p_media: "m1" });
  await setGroupCover("g1", undefined);
  expect(steps()).toEqual([["remove", [["g1/me-1.jpg"]]]]);
  await reportGroupPhoto("g1", "Spam");
  expect(mockDb.call("rpc:report_group_photo").first("rpc")).toEqual({ p_group: "g1", p_reason: "Spam" });
});
