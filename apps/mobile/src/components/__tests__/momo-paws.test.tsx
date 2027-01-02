import { render, screen } from "@testing-library/react-native";
import { Animated } from "react-native";

import { ARMS, DOWN, OTHER_ARM } from "@/components/momo-arm";
import { MomoCat } from "@/components/momo-cat";
import { LOOKS } from "@/components/momo-eyes";
import { TONGUES } from "@/lib/momo-face";
import { gaze } from "@/lib/momo-flight";
import { LENGTH } from "@/lib/momo-gesture";
import { claws, CUSHION, PERCH, PRESSES, pricks } from "@/lib/momo-knead";
import { HELD, NAP_HEAD } from "@/lib/momo-nap";
import { BITES, sec, valueAt } from "@/lib/momo-plan";
import { FRONT, SHIFT, shiftAt, SIDE, STROLLS, TURN } from "@/lib/momo-side";
import { LEG_UP, UNDER, WASH_MOVES, WASH_TONGUE } from "@/lib/momo-wash";
import { RISE, SEATED, SWIPES, TALL, UPRIGHT } from "@/lib/momo-stand";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/reduced-motion", () => ({ useReducedMotion: () => true }));

const id = (testID: string) => screen.queryByTestId(testID, { includeHiddenElements: true });

it("tırmalarken önce doğrulur, patiler sırayla çeker, izler silinmeden oturmaz", () => {
  expect(SWIPES.map((w) => w.other)).toEqual([false, true, false, true, false, true, false, true]);
  // Kapıyı açtırmak ister gibi: iki pati önünde yan yanadır.
  expect(SWIPES.every((w) => Math.abs(w.x) <= 32)).toBe(true);
  expect(SWIPES.every((w, i) => !i || w.from >= SWIPES[i - 1].to)).toBe(true);
  const tall = RISE[0].filter((_, i) => RISE[1][i] <= -TALL + 1e-6);
  expect(tall[0]).toBeLessThan(SWIPES[0].from);
  expect(tall[tall.length - 1]).toBeGreaterThan(SWIPES[SWIPES.length - 1].to);
  expect(RISE[1][RISE[1].length - 1]).toBe(0);
  // Gövde hiçbir an boş kalmaz: biri silinmeden öbürü tam görünür.
  expect(UPRIGHT[0][2]).toBeLessThanOrEqual(SEATED[0][1]);
  expect(SEATED[0][4]).toBeLessThanOrEqual(UPRIGHT[0][3]);
  for (const steps of [ARMS.scratch!, OTHER_ARM.scratch!])
    expect(steps.every((step, i) => !i || step[0] > steps[i - 1][0])).toBe(true);
});

it("minderde patilerini sırayla basar: minder altında kabarır, sönünce yere iner", async () => {
  for (const [at, value] of [
    PERCH,
    ...Object.values(CUSHION),
    ...[false, true].flatMap((o) => [claws(o), pricks(o)]),
  ]) {
    expect(value).toHaveLength(at.length);
    expect(at.every((x, i) => !i || x > at[i - 1])).toBe(true);
    expect(at[at.length - 1]).toBeCloseTo(1);
  }
  // Minder görünmezken yerde oturur.
  const gone = CUSHION.shown[0][4];
  PERCH[0].forEach((t, i) => (t <= 0.04 || t >= gone + 1e-6) && expect(PERCH[1][i]).toBeCloseTo(0));
  // Biri basarken öbürü kalkık.
  const y = (steps: typeof ARMS.knead, t: number) => steps!.find((step) => step[0] === t)![2];
  for (const { at, other } of PRESSES) {
    const [down, up] = other ? [OTHER_ARM.knead, ARMS.knead] : [ARMS.knead, OTHER_ARM.knead];
    expect(y(down, at) - y(up, at)).toBeGreaterThan(10);
  }
  // Tırnaklar yalnızca basan patide çıkar.
  const out = (other: boolean, t: number) => claws(other)[1][claws(other)[0].indexOf(t)];
  for (const { at, other } of PRESSES) {
    expect(out(other, at)).toBe(1);
    expect(claws(!other)[0]).not.toContain(at);
  }
  await render(<MomoCat size={84} act={{ gesture: "knead", at: new Animated.Value(0.5) }} />);
  expect(["cushion", "knead", "knead-other"].every((part) => id(`momo-${part}`))).toBe(true);
  expect(screen.getAllByTestId("momo-claws", { includeHiddenElements: true })).toHaveLength(2);
  await screen.rerender(<MomoCat size={84} />);
  expect(id("momo-cushion")).toBeNull();
});

it("temizlenirken önce patisini, sonra bacağını kaldırıp karnını yalar; arada patisiyle yüzünü siler", async () => {
  const [at, out] = TONGUES.wash!;
  const licking = (from: number, to: number) => at.some((t, i) => t > from && t < to && out[i] >= 1);
  const wipes = ARMS.wash!.filter((step) => step[2] === -80).map((step) => step[0]);
  expect(wipes).toHaveLength(3);
  expect(licking(0, wipes[0])).toBe(true);
  expect(licking(wipes[0], wipes[2])).toBe(false);
  expect(licking(wipes[2], LEG_UP.shown[0][2])).toBe(false);
  expect(licking(LEG_UP.shown[0][2], LEG_UP.shown[0][3])).toBe(true);
  for (const [when, value] of [LEG_UP.grown, LEG_UP.shown, WASH_TONGUE, WASH_MOVES.head, WASH_MOVES.nod]) {
    expect(value).toHaveLength(when.length);
    expect(when.every((t, i) => !i || t > when[i - 1])).toBe(true);
  }
  // Karnına eğilirken bacakları başının arkasındadır; yer değiştirince baş diktir, patisi yerdedir.
  const [behind, front] = [UNDER[0][2], UNDER[0][3]];
  const tilted = WASH_MOVES.head[0].filter((_, i) => WASH_MOVES.head[1][i] > 0);
  expect(behind).toBeLessThan(tilted[0]);
  expect(front).toBeGreaterThan(tilted[tilted.length - 1]);
  for (const steps of [ARMS.wash!, OTHER_ARM.wash!])
    expect(steps.find((step) => step[0] === UNDER[0][1])!.slice(1)).toEqual([...DOWN]);
  await render(<MomoCat size={84} act={{ gesture: "wash", at: new Animated.Value(0.5) }} />);
  expect(
    ["wash", "tongue", "leg-up"].every(
      (part) => screen.queryAllByTestId(`momo-${part}`, { includeHiddenElements: true }).length,
    ),
  ).toBe(true);
});

it("otururken ön patileri zeminin önüne sarkar; her jest aynı yerde başlayıp biter", () => {
  expect(DOWN[1]).toBeGreaterThan(5);
  for (const steps of [...Object.values(ARMS), ...Object.values(OTHER_ARM)])
    for (const [, ...place] of [steps[0], steps[steps.length - 1]]) expect(place).toEqual([...DOWN]);
});

it("tırmalarken gözleri iki patisine de bakar ama sağa sola atlamaz", () => {
  const [at, x] = gaze(-17, LOOKS.scratch!).x;
  expect([Math.min(...x) < -2, Math.max(...x) > 2]).toEqual([true, true]);
  // Yön değiştirirken hızı (birim / saniye): bir uçtan öbürüne en az yarım saniye.
  const speed = at.slice(1).map((t, i) => Math.abs(x[i + 1] - x[i]) / (((t - at[i]) * LENGTH.scratch) / 1000));
  expect(Math.max(...speed)).toBeLessThan(15);
});

it("kutunun kendi kenarını dişler: giderken ağzı boştur, kutu yere değince bırakır", async () => {
  const [at, shown] = BITES;
  const from = at[shown.indexOf(1)];
  // Kutuyu ekranın dışındayken kapar; ekranda görünürken ağzında bir şeyle gitmez.
  const outside = NAP_HEAD.x[0].filter((_, i) => NAP_HEAD.x[1][i] <= -160);
  expect(from).toBeGreaterThan(outside[0]);
  expect(from).toBeLessThan(outside[outside.length - 1]);
  expect(at[shown.lastIndexOf(1)]).toBeCloseTo(sec(4.46));
  // Kutunun yakın kenarı yandan görünen ağzın içinde: burnunun ucu ile yanağı arasında.
  expect(HELD + 52).toBeGreaterThan(-44);
  expect(HELD + 52).toBeLessThan(-26);
  await render(<MomoCat size={84} act={{ gesture: "box", at: new Animated.Value(sec(3)) }} />);
  expect(id("momo-bite")).toBeTruthy();
});

it("yürürken yüzü gittiği yana döner: iki baş üst üsteyken değişir, otururken karşıya bakar", async () => {
  const steps = [...new Set([...SIDE[0], ...FRONT[0]])].sort((a, b) => a - b);
  for (const t of steps) {
    expect(Math.max(valueAt(SIDE, t), valueAt(FRONT, t))).toBeCloseTo(1);
    // Değiştiği an dönüş yok denecek kadar azdır (yarım pikselden az): yüz atlamaz.
    if (t > 0) expect(Math.abs(valueAt(TURN, t))).toBeLessThan(0.02);
  }
  expect(TURN[0].every((t, i) => !i || t > TURN[0][i - 1])).toBe(true);
  expect(Math.max(...TURN[1])).toBe(1);
  for (const [from, to] of STROLLS) expect(valueAt(TURN, sec((from + to) / 2))).toBe(1);
  // Kutuyu ağzında tuttuğu her an ona dönüktür; uykuda ve otururken karşıya bakar.
  for (const t of BITES[0].filter((_, i) => BITES[1][i])) expect(valueAt(TURN, t)).toBe(1);
  for (const t of [0, 5.3, 9, 13.5, 15.7, 18, 20.9]) expect(valueAt(FRONT, sec(t))).toBe(1);
  // Kutudan öbür yana çıkar: yüzü de o yana döner, gözleri yer değiştirip aynalanır.
  expect(valueAt(TURN, sec(15))).toBe(-1);
  expect(shiftAt(-1, SHIFT.farEye, SHIFT.nearEye)).toEqual({ x: -SHIFT.nearEye.x, wide: SHIFT.nearEye.wide });
  expect(shiftAt(0, SHIFT.farEye, SHIFT.nearEye).wide).toBe(1);
  // Dönerken öne çıkan daha çok kayar.
  expect(SHIFT.nose.x).toBeLessThan(SHIFT.muzzle.x);
  expect(SHIFT.muzzle.x).toBeLessThan(SHIFT.nearEye.x);

  const act = { gesture: "box" as const, at: new Animated.Value(sec(3)) };
  const pictures = () =>
    screen.getByTestId("momo-side", { includeHiddenElements: true }).queryAll((n) => n.type === "Image").length;
  await render(<MomoCat size={84} act={act} />);
  const bare = pictures();
  for (const worn of [
    { season: "winter" },
    { season: "summer" },
    { gear: "headphones" },
    { gear: "reading" },
  ] as const) {
    await screen.rerender(<MomoCat size={84} act={act} {...worn} />);
    expect(pictures()).toBe(bare + 1);
  }
});
