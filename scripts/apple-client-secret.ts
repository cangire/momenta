// Supabase'in Apple sağlayıcısına girilecek istemci sırrını (.p8 ile imzalı JWT, 180 gün geçerli) üretir.
// Sır yalnızca standart çıktıya yazılır; panoya kopyalamak için sonuna `| pbcopy` ekle, terminalde görünmez.
//
//   npx -y deno@2 run --allow-read scripts/apple-client-secret.ts \
//     --team <Team ID> --key <Key ID> --client app.momenta.signin --p8 ~/Gizli/AuthKey_XXXX.p8 | pbcopy
//
// 180 gün sonra yeniden çalıştırıp Supabase'e yapıştırmak gerekir (docs/later.md).

import { appleClientSecret } from "../supabase/functions/_shared/apple-revoke.ts";

const TTL_DAYS = 180;

function arg(name: string): string {
  const i = Deno.args.indexOf(`--${name}`);
  const v = i >= 0 ? Deno.args[i + 1] : undefined;
  if (!v) {
    console.error(`Eksik: --${name}. Kullanım dosyanın başında.`);
    Deno.exit(1);
  }
  return v;
}

const p8 = arg("p8").replace(/^~(?=\/)/, Deno.env.get("HOME") ?? "~");
const secret = await appleClientSecret(
  { teamId: arg("team"), keyId: arg("key"), clientId: arg("client"), privateKey: await Deno.readTextFile(p8) },
  Math.floor(Date.now() / 1000),
  TTL_DAYS * 24 * 3600,
);
const until = new Date(Date.now() + TTL_DAYS * 24 * 3600 * 1000).toISOString().slice(0, 10);
console.error(`İstemci sırrı üretildi (${until} tarihine kadar geçerli).`);
console.log(secret);
