import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Animated, StyleSheet } from "react-native";

import { aim, ARMS, LINKS as ARM_LINKS } from "@/components/momo-arm";
import { MomoCat } from "@/components/momo-cat";
import { FLICKS } from "@/components/momo-ears";
import { LOOKS } from "@/components/momo-eyes";
import { TWITCHES } from "@/components/momo-nose";
import { KERNELS, MomoPopcorn } from "@/components/momo-popcorn";
import { linkAngles, LINKS } from "@/components/momo-tail";
import type { Track } from "@/lib/momo-gesture";
import { TONGUES } from "@/lib/momo-face";
import { FLAP, FLIGHT, gaze, SNEEZE } from "@/lib/momo-flight";
import { fall, EVERY_MS, FIRST_MS, LENGTH, MOMO_GESTURES, MOVES, resetGestures, smooth } from "@/lib/momo-gesture";
import { CARTON, CURLED, DRAPED, HELD, LEAPS, NAP_HEAD, SITTER, WALKS } from "@/lib/momo-nap";
import { NAP_SECONDS, sec } from "@/lib/momo-plan";
import { WAIT_MS } from "@/lib/momo-loaded";
import { useReducedMotion } from "@/lib/reduced-motion";
import { shuffled } from "@/lib/shuffled";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/reduced-motion", () => ({ useReducedMotion: jest.fn(() => false) }));

const id = (testID: string) => screen.queryAllByTestId(testID, { includeHiddenElements: true })[0] ?? null;
const pass = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

beforeEach(() => {
  resetGestures();
  // Karıştırma listeyi olduğu gibi bırakır.
  jest.spyOn(Math, "random").mockReturnValue(0.999);
  jest.useFakeTimers();
  jest.mocked(useReducedMotion).mockReturnValue(false);
  // Zamana bağlı ilerleyen sade bir canlandırma: jest bitince sıradaki beklenir.
  jest.spyOn(Animated, "timing").mockImplementation((_, config) => {
    let timer: ReturnType<typeof setTimeout>;
    return {
      start: (done?: (result: { finished: boolean }) => void) =>
        void (timer = setTimeout(() => done?.({ finished: true }), config.duration)),
      stop: () => clearTimeout(timer),
      reset: () => {},
      _isUsingNativeDriver: () => false,
    } as unknown as Animated.CompositeAnimation;
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it("jestler arada bir ve sırayla oynar, aralarında sakin oturur", async () => {
  await render(<MomoCat size={84} gestures={MOMO_GESTURES} />);
  expect(id("momo-lick")).toBeNull();
  await pass(FIRST_MS);
  expect(id("momo-lick")).toBeTruthy();
  await pass(LENGTH.lick);
  expect(id("momo-lick")).toBeNull();
  await pass(EVERY_MS - 1);
  expect(id("momo-push")).toBeNull();
  await pass(1);
  expect(id("momo-push")).toBeTruthy();
  expect(id("momo-popcorn")).toBeTruthy();
});

it("mısır kutusu her turda gelir", async () => {
  await render(<MomoCat size={84} gestures={MOMO_GESTURES} />);
  await pass(FIRST_MS);
  for (let i = 0; i < MOMO_GESTURES.length * 2; i++) {
    const g = MOMO_GESTURES[i % MOMO_GESTURES.length];
    expect(id(`momo-${g}`)).toBeTruthy();
    expect(!!id("momo-popcorn")).toBe(g === "push");
    await pass(LENGTH[g]);
    await pass(EVERY_MS);
  }
});

it("sıra sayfadan çıkınca kaldığı yerden sürer: kısa ziyaretlerde hep aynı jest görülmez", async () => {
  const seen: string[] = [];
  for (const g of MOMO_GESTURES) {
    const view = await render(<MomoCat size={84} gestures={MOMO_GESTURES} />);
    await pass(FIRST_MS);
    if (id(`momo-${g}`)) seen.push(g);
    if (g === "chase") expect(id("momo-butterfly")).toBeTruthy();
    // Arka ayaklarının üstünde iki patisiyle ekranı tırmalar: patilerinin içi ve izler görünür.
    if (g === "scratch") expect(["pad", "pad-other", "marks", "hind"].every((part) => id(`momo-${part}`))).toBe(true);
    await view.unmount();
    // Taklit canlandırma durdurulamaz: kapanan ekranın sayacı sıradakini tüketmesin.
    jest.clearAllTimers();
  }
  expect(seen).toEqual(MOMO_GESTURES);
});

it("jestler karışık sırayla gelir: her turda hepsi bir kez, aynısı art arda değil", () => {
  jest.mocked(Math.random).mockRestore();
  const next = shuffled(MOMO_GESTURES);
  const seen = Array.from({ length: MOMO_GESTURES.length * 30 }, next);
  expect(seen.every((g, i) => !i || g !== seen[i - 1])).toBe(true);
  for (let i = 0; i < seen.length; i += MOMO_GESTURES.length)
    expect([...seen.slice(i, i + MOMO_GESTURES.length)].sort()).toEqual([...MOMO_GESTURES].sort());
  expect(shuffled(["tek"])()).toBe("tek");
});

it("uyurken yalnızca esner", async () => {
  await render(<MomoCat size={84} mood="sleep" gestures={MOMO_GESTURES} />);
  await pass(FIRST_MS);
  expect(id("momo-yawn")).toBeTruthy();
});

it("kelebek dışarıdan gelip gider, kanadı hep oynar; gözler onu izler ve sonunda düz bakar", () => {
  for (const [at, value] of [FLIGHT.x, FLIGHT.y, FLAP, gaze(-17, FLIGHT).x, gaze(17, FLIGHT).y]) {
    expect(value).toHaveLength(at.length);
    expect([at[0], at[at.length - 1]]).toEqual([0, 1]);
    expect(at.every((x, i) => !i || x > at[i - 1])).toBe(true);
  }
  const [left, right] = [gaze(-17, FLIGHT), gaze(17, FLIGHT)];
  for (const { x, y } of [left, right]) {
    const far = x[1].map((dx, i) => Math.hypot(dx, y[1][i]));
    expect(Math.max(...far)).toBeCloseTo(2.7);
    expect(far[far.length - 1]).toBeCloseTo(0);
  }
  // Yandayken iki göz de o yana, burnundayken birbirine bakar (şaşı).
  const when = (t: number) => left.x[0].findIndex((at) => at >= t);
  expect([left.x[1][when(0.25)] < -2, right.x[1][when(0.25)] < -2]).toEqual([true, true]);
  expect([left.x[1][when(0.7)] > 2, right.x[1][when(0.7)] < -2]).toEqual([true, true]);
});

it("gözleri hep aynı gözdür: jest olsa da olmasa da göz bebekleri durur, yalnızca bakış değişir", async () => {
  await render(<MomoCat size={84} gestures={MOMO_GESTURES} />);
  const pupils = () => screen.queryAllByTestId("momo-pupil", { includeHiddenElements: true });
  expect(pupils()).toHaveLength(2);
  await pass(FIRST_MS);
  for (const g of MOMO_GESTURES) {
    expect(id(`momo-${g}`)).toBeTruthy();
    expect(pupils()).toHaveLength(2);
    await pass(LENGTH[g] + EVERY_MS);
  }
  await screen.rerender(<MomoCat size={84} mood="sleep" />);
  // Uyurken kapalı gözlü yüz üstünü örter; uyanınca gözler yeniden yüklenmez.
  const shown = (face: string) => StyleSheet.flatten(id(`momo-face-${face}`)!.props.style).opacity;
  expect([shown("sleep"), shown("happy"), pupils().length]).toEqual([1, 0, 2]);
  await screen.rerender(<MomoCat size={84} mood="happy" />);
  expect([shown("sleep"), shown("happy"), pupils().length]).toEqual([0, 1, 2]);
  for (const { x, y } of Object.values(LOOKS)) {
    expect(y[0]).toEqual(x[0]);
    expect([x[1].length, y[1].length]).toEqual([x[0].length, x[0].length]);
  }
  // Kutu düşerken aşağı bakar.
  const { y } = gaze(-17, LOOKS.push!);
  expect(y[1][y[0].findIndex((at) => at >= 0.84)]).toBeGreaterThan(2);
});

it("takılan gözlük şapkayla durur, kulaklık şapkanın yerine geçer; yaz gözlüğü ikinci gözlükle çakışmaz", async () => {
  await render(<MomoCat size={84} season="winter" gear="cinema" />);
  expect([id("momo-gear-cinema"), id("momo-hat-winter")].every(Boolean)).toBe(true);
  await screen.rerender(<MomoCat size={84} season="winter" gear="headphones" />);
  expect(id("momo-hat-winter")).toBeNull();
  await screen.rerender(<MomoCat size={84} season="summer" gear="reading" />);
  expect(id("momo-hat-summer")).toBeNull();
});

it("hareket azaltıldığında ve jest istenmediğinde oynamaz", async () => {
  const quiet = async (ui: React.ReactElement) => {
    const view = await render(ui);
    await pass(FIRST_MS + 100);
    expect(id("momo-lick")).toBeNull();
    await view.unmount();
  };
  await quiet(<MomoCat size={84} />);
  jest.mocked(useReducedMotion).mockReturnValue(true);
  await quiet(<MomoCat size={84} gestures={MOMO_GESTURES} />);
});

it("hareket çizelgeleri düzgün: anlar 0'dan 1'e artar, her ana bir değer düşer", () => {
  for (const { head, body } of Object.values(MOVES))
    for (const [at, value] of [head, body, smooth(head), smooth(body)]) {
      expect(value).toHaveLength(at.length);
      expect([at[0], at[at.length - 1]]).toEqual([0, 1]);
      expect(at.every((x, i) => !i || x > at[i - 1])).toBe(true);
    }
});

it("yumuşatma ana noktaları korur; düşüş gittikçe hızlanır ve sonunda durur", () => {
  const [at, value] = smooth([
    [0, 0.5, 1],
    [0, 10, 0],
  ]);
  expect(value[at.indexOf(0.5)]).toBeCloseTo(10);
  const [, y] = fall(0.6, 0.8, 2);
  const steps = y.slice(1, -1).map((v, i) => y[i + 2] - v);
  expect(steps.slice(0, -1).every((d, i) => !i || d > steps[i - 1])).toBe(true);
  expect(steps[steps.length - 1]).toBe(0);
});

it("mısırlar vuruşta ve düşerken dökülür; sonunda kutu boş kalır", async () => {
  expect(KERNELS.filter((k) => k.from < 0.65)).toHaveLength(4);
  // Kalanı iki yana, farklı anlarda dökülür: kutu bir anda değil, giderek boşalır.
  const spilled = KERNELS.filter((k) => k.from >= 0.68);
  expect(new Set(spilled.map((k) => k.from)).size).toBe(8);
  expect(new Set(spilled.map((k) => Math.sign(k.dx))).size).toBe(2);
  expect(KERNELS.every((k) => k.to < 1)).toBe(true);

  const inside = async (at: number) => {
    const view = await render(<MomoPopcorn at={new Animated.Value(at)} size={84} />);
    const count = screen
      .getAllByTestId("momo-popcorn-inside", { includeHiddenElements: true })
      .filter((k) => StyleSheet.flatten(k.props.style).opacity === 1).length;
    await view.unmount();
    return count;
  };
  expect([await inside(0.3), await inside(0.65), await inside(0.74), await inside(0.82)]).toEqual([12, 8, 4, 0]);
});

it("kuyruk dalgası kesintisiz döner ve uca doğru daha çok kıvrılır", () => {
  const spread = LINKS.map((_, i) => {
    const angles = linkAngles(i);
    expect(angles[0]).toBeCloseTo(angles[angles.length - 1]);
    return Math.max(...angles) - Math.min(...angles);
  });
  expect(spread.every((s, i) => !i || s > spread[i - 1])).toBe(true);
  // Uyurken aynı kıvrımın küçüğü.
  const calm = linkAngles(LINKS.length - 1, 0.45);
  expect(Math.max(...calm) - Math.min(...calm)).toBeLessThan(spread[LINKS.length - 1] / 2);
});

it("kulaklar arada bir seğirir: çoğu zaman kıpırtısız, dalga başta ve sonda durur", () => {
  for (const [at, angle] of Object.values(FLICKS)) {
    expect(angle).toHaveLength(at.length);
    expect([at[0], at[at.length - 1], angle[0], angle[angle.length - 1]]).toEqual([0, 1, 0, 0]);
    expect(at.every((x, i) => !i || x > at[i - 1])).toBe(true);
    const moving = at.reduce((sum, x, i) => (i && (angle[i] || angle[i - 1]) ? sum + x - at[i - 1] : sum), 0);
    expect(moving).toBeLessThan(0.3);
  }
});

it("jestler dinlenme duruşunda başlar ve biter: baş ve beden dik", () => {
  for (const { head, body } of Object.values(MOVES))
    for (const [, value] of [head, body]) expect([value[0], value[value.length - 1]]).toEqual([0, 0]);
});

it("uzanan kol ön ayağın yerinde başlar ve biter; boyunu aşmaz, kıvrım eklemlere paylaşılır", () => {
  for (const steps of Object.values(ARMS)) {
    const { lift, reach, bend } = aim(steps);
    for (const [at, value] of [lift, reach, bend]) {
      expect(value).toHaveLength(at.length);
      expect([at[0], at[at.length - 1]]).toEqual([0, 1]);
      expect(at.every((x, i) => !i || x > at[i - 1])).toBe(true);
    }
    const down = steps[0].slice(1);
    expect(steps[steps.length - 1].slice(1)).toEqual(down);
    expect(Math.max(...reach[1])).toBeLessThan(1.2);
    expect(Math.min(...reach[1])).toBeGreaterThan(0.25);
  }
  expect(aim([[0, -69, -34, 0]]).lift[1][0]).toBeCloseTo(0);
  expect(ARM_LINKS.reduce((sum, l) => sum + l.share, 0)).toBeCloseTo(1);
  expect(Math.max(...ARM_LINKS.map((l) => l.share))).toBeLessThan(0.4);
});

it("kol ve dil belirip silinmez: ön bacaklar hep durur, jestte kalkıp yerine iner; dil ağızdan uzar, geri çekilir", async () => {
  await render(<MomoCat size={84} gestures={MOMO_GESTURES} />);
  const legs = () => screen.queryAllByTestId("momo-leg", { includeHiddenElements: true }).length;
  expect(legs()).toBe(2);
  await pass(FIRST_MS);
  expect(legs()).toBe(1);
  expect(StyleSheet.flatten(id("momo-lick")!.props.style).opacity).toBeUndefined();
  expect(StyleSheet.flatten(id("momo-tongue")!.props.style).opacity).toBeUndefined();
  await pass(LENGTH.lick);
  expect(legs()).toBe(2);
  for (const [, out] of Object.values(TONGUES))
    expect([out[0], out[out.length - 1], Math.max(...out) >= 1]).toEqual([0, 0, true]);
});

it("kelebek burnunu gıdıklar, hapşırınca kaçar; koklarken burnu kıpırdar", async () => {
  // Konduğu yerde burnu kıpırdar, kelebek ancak hapşırınca kalkar.
  const [at, y] = FLIGHT.y;
  const x = FLIGHT.x[1];
  const perched = at.filter((t, i) => t > 0.6 && Math.abs(x[i]) < 5 && y[i] > -85);
  expect(perched[perched.length - 1]).toBe(SNEEZE);
  const [when, up] = TWITCHES.chase!;
  const moves = when.filter((_, i) => up[i] === 1);
  expect([Math.min(...moves) > perched[0], Math.max(...moves) < SNEEZE]).toEqual([true, true]);
  for (const [t, value] of [...Object.values(TWITCHES), MOVES.chase.nod!, MOVES.sniff.nod!]) {
    expect(value).toHaveLength(t.length);
    expect(t.every((x, i) => !i || x > t[i - 1])).toBe(true);
    expect([value[0], value[value.length - 1]]).toEqual([0, 0]);
  }
  await render(<MomoCat size={84} gestures={["chase", "sniff"]} />);
  expect(id("momo-nose")).toBeTruthy();
  await pass(FIRST_MS);
  expect([id("momo-sneeze"), id("momo-puffs")].every(Boolean)).toBe(true);
  await pass(LENGTH.chase + EVERY_MS);
  expect(id("momo-sniff")).toBeTruthy();
  expect(id("momo-puffs")).toBeNull();
});

it("kutuyu ağzında getirir: içinde uyur, esneyip silkelenir, dışarı atlar ve kutuyu çubuktan düşürür", async () => {
  const tracks = [
    ...Object.values(NAP_HEAD),
    ...Object.values(SITTER),
    ...Object.values(CURLED),
    ...Object.values(CARTON),
  ];
  for (const [at, value] of [
    ...tracks,
    DRAPED,
    ...LEAPS.flatMap((l) => [l.x, l.y, l.tilt, l.shown]),
    ...WALKS.flatMap((w) => [w.x, ...w.steps]),
  ]) {
    expect(value).toHaveLength(at.length);
    expect(at[0]).toBe(0);
    expect(at[at.length - 1]).toBeCloseTo(1);
    expect(at.every((x, i) => !i || x > at[i - 1])).toBe(true);
  }
  // Başı yerinde başlar ve biter.
  const ends = ([, v]: Track) => [v[0], v[v.length - 1]];
  expect([ends(NAP_HEAD.x), ends(NAP_HEAD.y), ends(NAP_HEAD.tilt), ends(NAP_HEAD.scale)]).toEqual([
    [0, 0],
    [0, 0],
    [0, 0],
    [1, 1],
  ]);
  // Her an tek gövde görünür: oturan, yürüyen, sıçrayan ya da kıvrılan (geçiş anında en çok ikisi).
  const shown = ([at, v]: Track, t: number) => {
    const i = Math.max(
      1,
      at.findIndex((x) => x >= t),
    );
    return v[i - 1] + ((v[i] - v[i - 1]) * (t - at[i - 1])) / (at[i] - at[i - 1]);
  };
  const bodies = [SITTER.shown, CURLED.shown, ...LEAPS.map((l) => l.shown), ...WALKS.flatMap((w) => w.steps)];
  const counts = Array.from({ length: 2000 }, (_, i) => bodies.filter((b) => shown(b, (i + 0.5) / 2000) > 0.99).length);
  expect(Math.max(...counts)).toBeLessThanOrEqual(2);
  expect(Math.min(...counts)).toBe(1);
  expect(counts.filter((c) => c !== 1).length).toBeLessThan(160);
  expect(LENGTH.box).toBe(NAP_SECONDS * 1000);
  // Kutu gelirken hep ağzındadır; içindeyken küçülmez.
  const [came, went] = [WALKS[1].steps[0][0][2], sec(4.15)];
  for (let t = came; t < went; t += 0.005) expect(shown(CARTON.x, t) - shown(NAP_HEAD.x, t)).toBeCloseTo(HELD, 0);
  // Bütün bedeni sahneden çıkmaz: kenarda yalnızca yüzü dışarıdadır (ekranın kenarı -150). Kutuyu geri geri getirir.
  expect(Math.min(...NAP_HEAD.x[1])).toBeGreaterThan(-170);
  expect(WALKS.every((w) => w.side === 1)).toBe(true);
  expect(Math.min(...CARTON.tall[1])).toBeGreaterThanOrEqual(0.95);
  // İçinden çıkarken arka ayakları (resimde (62,-40)) kutunun altından görünmez.
  const { y, tilt } = LEAPS[1];
  const start = LEAPS[1].shown[0][2];
  const angle = (shown(tilt, start) * Math.PI) / 180;
  expect(shown(y, start + 1e-4) - 65 + 62 * Math.sin(angle) + 25 * Math.cos(angle)).toBeLessThan(-2);
  // Kutu ancak Momo dışarıda oturunca, patisi değdikten sonra düşer; düşmeden silinmez.
  const drop = CARTON.y[0][CARTON.y[1].findIndex((y) => y > 0) - 1];
  expect(drop).toBeGreaterThan(WALKS[3].steps[1][0][WALKS[3].steps[1][0].length - 2]);
  const reach = ARMS.box!.reduce((far, step) => (step[1] < far[1] ? step : far));
  expect(Math.abs(reach[0] - drop)).toBeLessThan(0.02);
  expect(shown(CARTON.y, CARTON.shown[0][3])).toBeGreaterThan(146);

  await render(<MomoCat size={84} gestures={["box", "lick"]} />);
  await pass(FIRST_MS);
  expect(
    ["momo-box", "momo-carton", "momo-carton-front", "momo-drape", "momo-snores", "momo-yawn"].every((x) => id(x)),
  ).toBe(true);
  await pass(LENGTH.box);
  expect(id("momo-carton")).toBeNull();
});

it("gece kıvrılıp yatar: z'ler yalnızca o zaman; sevilince gözünü kapatması yatırmaz", async () => {
  await render(<MomoCat size={84} mood="sleep" />);
  expect(id("momo-snores")).toBeTruthy();
  await screen.rerender(<MomoCat size={84} mood="sleep" lying={false} />);
  expect(id("momo-snores")).toBeNull();
  await screen.rerender(<MomoCat size={84} />);
  expect(id("momo-snores")).toBeNull();
});

describe("bütün resimler yüklenmeden görünmez", () => {
  const seen = () => StyleSheet.flatten(id("momo-parts")!.props.style).opacity === 1;
  const pictures = () =>
    screen.container.queryAll((n) => typeof n.props.onLoad === "function", {
      includeSelf: false,
      deepest: true,
    } as never);

  it("son parça gelince tek seferde belirir, sonradan takılan şapka yeniden gizlemez", async () => {
    await render(<MomoCat size={84} gear="cinema" />);
    const all = pictures();
    expect(all).toHaveLength(13);
    for (const picture of all) {
      expect(seen()).toBe(false);
      await fireEvent(picture, "load");
    }
    expect(seen()).toBe(true);
    await screen.rerender(<MomoCat size={84} gear="cinema" season="winter" />);
    expect(seen()).toBe(true);
  });

  it("bir resim gelmezse sonsuza dek gizli kalmaz", async () => {
    await render(<MomoCat size={84} />);
    await pass(WAIT_MS - 1);
    expect(seen()).toBe(false);
    await pass(1);
    expect(seen()).toBe(true);
  });
});
