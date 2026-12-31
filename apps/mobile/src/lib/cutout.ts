import { requireOptionalNativeModule } from "expo";
import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";

import { t } from "@/lib/i18n";

/** Fotoğraftan kesilen kişi / nesne: aynı boyutta düz ve beyaz kenarlı (çıkartma) iki PNG. */
export interface Cutout {
  /** Kayıtlı çıkartmanın dosya kökü; kaydedilemediyse geçici dosyanın adresi. */
  id: string;
  plain: string;
  outlined: string;
  aspect: number;
}

interface CutoutModule {
  supported: boolean;
  cut(uri: string): Promise<{ plain: string; outlined: string; width: number; height: number }>;
}

// Yalnızca yeni derlemelerde var (modules/momenta-cutout); eskisinde, web'de ve iOS 16'da düğmeler görünmez.
const native = Platform.OS === "web" ? null : requireOptionalNativeModule<CutoutModule>("MomentaCutout");
export const cutoutAvailable = !!native?.supported;

/** Cihazda saklanan en fazla çıkartma; aşılınca en eskisi silinir. */
export const MAX_CUTOUTS = 30;

const NAME = /^(\d+)-(\d+)\.p\.png$/;

/** Dosya adlarından kayıtlı çıkartmalar, en yenisi önce (oran adın içinde: `<zaman>-<oran×1000>.p.png`). */
export function parseCutouts(files: { name: string; uri: string }[]): Cutout[] {
  const uris = new Map(files.map((f) => [f.name, f.uri]));
  return files
    .flatMap(({ name, uri }) => {
      const m = NAME.exec(name);
      const outlined = m && uris.get(`${m[1]}-${m[2]}.o.png`);
      return m && outlined ? [{ id: `${m[1]}-${m[2]}`, plain: uri, outlined, aspect: Number(m[2]) / 1000 }] : [];
    })
    .sort((a, b) => parseInt(b.id, 10) - parseInt(a.id, 10));
}

// Hesap başına ayrı klasör: aynı telefondaki başka hesap görmez. Dosyalar telefondan çıkmaz.
const folder = (userId: string) => new Directory(Paths.document, "cutouts", userId);

export async function listCutouts(userId: string): Promise<Cutout[]> {
  if (!cutoutAvailable) return [];
  const dir = folder(userId);
  return dir.exists ? parseCutouts(dir.list().map((f) => ({ name: f.name, uri: f.uri }))) : [];
}

export async function deleteCutout(userId: string, id: string): Promise<void> {
  const dir = folder(userId);
  for (const kind of ["p", "o"]) {
    const f = new File(dir, `${id}.${kind}.png`);
    if (f.exists) f.delete();
  }
}

/** Hesap silinince telefondaki çıkartmalar da gider. */
export async function clearCutouts(userId: string): Promise<void> {
  if (!cutoutAvailable) return;
  const dir = folder(userId);
  if (dir.exists) dir.delete();
}

const MESSAGES = {
  ERR_CUTOUT_NO_SUBJECT: "cutout.noSubject",
  ERR_CUTOUT_DOWNLOADING: "cutout.downloading",
} as const;

/** Fotoğraftaki kişiyi / nesneyi arka plandan ayırır (telefonda) ve çıkartmalara ekler. */
export async function cutOut(userId: string, uri: string): Promise<Cutout> {
  if (!native) throw new Error(t("cutout.failed"));
  let made;
  try {
    made = await native.cut(uri);
  } catch (e) {
    const code = (e as { code?: string } | null)?.code as keyof typeof MESSAGES;
    throw new Error(t(MESSAGES[code] ?? "cutout.failed"));
  }
  const aspect = made.width / made.height;
  try {
    const dir = folder(userId);
    if (!dir.exists) dir.create({ intermediates: true });
    const id = `${Date.now()}-${Math.round(aspect * 1000)}`;
    const [plain, outlined] = await Promise.all(
      [made.plain, made.outlined].map(async (from, i) => {
        const to = new File(dir, `${id}.${i ? "o" : "p"}.png`);
        await new File(from).move(to);
        return to.uri;
      }),
    );
    for (const old of (await listCutouts(userId)).slice(MAX_CUTOUTS)) await deleteCutout(userId, old.id);
    return { id, plain, outlined, aspect };
  } catch {
    // Saklanamadıysa (ör. yer yok) kesilen yine kullanılabilir.
    return { id: made.plain, plain: made.plain, outlined: made.outlined, aspect };
  }
}
