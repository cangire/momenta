import { getMemeAudio, getMemeFx } from "@/lib/meme-audio";

const mockRows = [
  { id: "klipy", image_url: "https://static.klipy.com/ii/a/1.gif" },
  { id: "own", image_url: "https://x.supabase.co/storage/v1/object/public/memes/u/1.jpg" },
].map((r) => ({
  ...r,
  audio_url: "https://x/ses.m4a",
  audio_rate: 1,
  audio_ms: 900,
  clip_youtube_id: null,
  clip_start: null,
  clip_end: null,
  video_url: null,
  overlays: [{ kind: "text", text: "Selam", x: 0.5, y: 0.5, size: 0.1, start: 0, end: 0 }],
}));

jest.mock("@/lib/supabase", () => ({
  supabase: { from: () => ({ select: () => ({ in: async () => ({ data: mockRows, error: null }) }) }) },
}));

describe("KLIPY GIF'i olduğu gibi", () => {
  it("eski paylaşımdaki ses ve katman gösterilmez", async () => {
    expect(await getMemeAudio("klipy")).toBeNull();
    expect(await getMemeFx("klipy")).toBeNull();
  });

  it("kullanıcının kendi görselinde ikisi de kalır", async () => {
    expect((await getMemeAudio("own"))?.url).toBe("https://x/ses.m4a");
    expect(await getMemeFx("own")).toHaveLength(1);
  });
});
