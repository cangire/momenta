// Uygulama tsconfig'inde Node tipleri yok: yalnızca gereken kadarı (router-dir.test.ts ile aynı).
declare const __dirname: string;
/* eslint-disable @typescript-eslint/no-require-imports */
const { readdirSync, readFileSync } = require("fs") as {
  readdirSync(p: string, o: { withFileTypes: true }): { name: string; isDirectory(): boolean }[];
  readFileSync(p: string, enc: "utf8"): string;
};
const { join } = require("path") as { join(...parts: string[]): string };
/* eslint-enable @typescript-eslint/no-require-imports */

/**
 * Yeni dosyalar 400 satırı geçmez (kullanıcı kararı, 2026-12-27): geçecekse önce parçalara bölünür; zorunluysa
 * kullanıcıdan onay alınıp aşağıya eklenir. Listedekiler karardan önce de uzundu: bölündükçe listeden çıkarılır.
 */
const MAX_LINES = 400;
const ROOT = join(__dirname, "../../../..");
const DIRS = ["apps/mobile/src", "packages/shared/src", "supabase/functions"];
/** Kod sayılmayanlar: testler ve metin dosyaları. */
const SKIP = /__tests__|_test\.ts$|\.test\.tsx?$|\/locales\/|\/test-utils\/|\/node_modules\//;

const KNOWN_LONG = new Set([
  "apps/mobile/src/app/(app)/(tabs)/feed.tsx",
  "apps/mobile/src/app/(app)/(tabs)/index.tsx",
  "apps/mobile/src/app/(app)/(tabs)/library.tsx",
  "apps/mobile/src/app/(app)/(tabs)/search.tsx",
  "apps/mobile/src/app/(app)/admin-ads.tsx",
  "apps/mobile/src/app/(app)/admin.tsx",
  "apps/mobile/src/app/(app)/calendar.tsx",
  "apps/mobile/src/app/(app)/creation-new.tsx",
  "apps/mobile/src/app/(app)/discover.tsx",
  "apps/mobile/src/app/(app)/group/[id].tsx",
  "apps/mobile/src/app/(app)/guide.tsx",
  "apps/mobile/src/app/(app)/list/[id].tsx",
  "apps/mobile/src/app/(app)/media/[id].tsx",
  "apps/mobile/src/app/(app)/meme-new.tsx",
  "apps/mobile/src/app/(app)/meme/[id].tsx",
  "apps/mobile/src/app/(app)/music-import.tsx",
  "apps/mobile/src/app/(app)/recommendation/[id].tsx",
  "apps/mobile/src/app/(app)/reels.tsx",
  "apps/mobile/src/app/(app)/settings.tsx",
  "apps/mobile/src/app/(app)/stats.tsx",
  "apps/mobile/src/app/(app)/video-import.tsx",
  "apps/mobile/src/app/(app)/year-summary.tsx",
  "apps/mobile/src/app/sign-in.tsx",
  "apps/mobile/src/components/community-comments.tsx",
  "apps/mobile/src/components/dub-editor.tsx",
  "apps/mobile/src/components/episode-progress.tsx",
  "apps/mobile/src/components/feed-card.tsx",
  "apps/mobile/src/components/group-events.tsx",
  "apps/mobile/src/components/meme-canvas.tsx",
  "apps/mobile/src/components/own-video-dub.tsx",
  "apps/mobile/src/components/reviews-section.tsx",
  "apps/mobile/src/lib/community.ts",
  "apps/mobile/src/lib/guide-demos.ts",
  "apps/mobile/src/lib/social.ts",
  "apps/mobile/src/lib/video-import.ts",
  "packages/shared/src/index.ts",
  "supabase/functions/_shared/anilist.ts",
  "supabase/functions/_shared/applemusic.ts",
  "supabase/functions/_shared/comics.ts",
  "supabase/functions/_shared/igdb.ts",
  "supabase/functions/_shared/itunes.ts",
  "supabase/functions/_shared/openlibrary.ts",
  "supabase/functions/_shared/tmdb.ts",
  "supabase/functions/_shared/youtube.ts",
  "supabase/functions/community/index.ts",
  "supabase/functions/reels/index.ts",
  "supabase/functions/search/index.ts",
  "supabase/functions/suggestions/index.ts",
]);

function sourceFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const file = `${dir}/${e.name}`;
    if (SKIP.test(`${file}${e.isDirectory() ? "/" : ""}`)) return [];
    if (e.isDirectory()) return sourceFiles(file);
    return /\.tsx?$/.test(e.name) ? [file] : [];
  });
}

it("yeni dosyalar 400 satırı geçmez", () => {
  const files = DIRS.flatMap(sourceFiles);
  expect(files.length).toBeGreaterThan(300);
  const long = files
    .filter((f) => !KNOWN_LONG.has(f))
    .map((f) => ({ f, n: readFileSync(join(ROOT, f), "utf8").trimEnd().split("\n").length }))
    .filter((x) => x.n > MAX_LINES)
    .map((x) => `${x.f}: ${x.n}`);
  expect(long).toEqual([]);
});

export {};
