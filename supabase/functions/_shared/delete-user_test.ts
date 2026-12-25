import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { deleteUserCompletely } from "./delete-user.ts";

function fakeDb(opts: { files?: string[]; apple?: string; error?: Error }) {
  const log: string[] = [];
  const bucket = {
    list: () => Promise.resolve({ data: (opts.files ?? []).map((name) => ({ name })) }),
    remove: (paths: string[]) => Promise.resolve(void log.push(`dosya:${paths.join(",")}`)),
  };
  const row = { data: opts.apple ? { refresh_token: opts.apple } : null };
  const query = { select: () => query, eq: () => query, maybeSingle: () => Promise.resolve(row) };
  const db = {
    storage: { from: () => bucket },
    from: () => query,
    auth: {
      admin: {
        deleteUser: (id: string) => {
          log.push(`sil:${id}`);
          return Promise.resolve({ error: opts.error ?? null });
        },
      },
    },
  };
  // deno-lint-ignore no-explicit-any
  return { db: db as any, log };
}

Deno.test("deleteUserCompletely: dosyalar ve Apple bağlantısı hesaptan önce kaldırılır", async () => {
  const { db, log } = fakeDb({ files: ["a.jpg"], apple: "tok" });
  await deleteUserCompletely(db, "u1", (t) => {
    log.push(`apple:${t}`);
    return Promise.resolve("ok") as never;
  });
  assertEquals(log, ["dosya:u1/a.jpg", "apple:tok", "sil:u1"]);
});

Deno.test("deleteUserCompletely: hesap silinemezse hata yukarı çıkar", async () => {
  const { db } = fakeDb({ error: new Error("olmadı") });
  await assertRejects(() => deleteUserCompletely(db, "u1"), Error, "olmadı");
});
