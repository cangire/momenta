import { render, screen } from "@testing-library/react-native";
import { Animated } from "react-native";

import { MomoCat } from "@/components/momo-cat";
import { FLAT, LENGTH, type MomoGesture, type Track } from "@/lib/momo-gesture";
import { actBend, idleBend, trotBend } from "@/lib/momo-whiskers";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/reduced-motion", () => ({ useReducedMotion: () => true }));

const MOODS = ["idle", "happy", "sleep", "cross"] as const;
const GESTURES = Object.keys(LENGTH) as MomoGesture[];
const SIDES = ["left", "right"] as const;
const each = [0, 1, 2].flatMap((w) => [0, 1, 2, 3].map((link) => [w, link] as const));
/** Bıyığın ucunun, eklemler toplanınca `t` anındaki açısı. */
const tip = (bend: (link: number) => Track, t: number) =>
  [0, 1, 2, 3].reduce((sum, link) => {
    const [at, value] = bend(link);
    const i = Math.max(
      1,
      at.findIndex((a) => a >= t),
    );
    return sum + value[i - 1] + ((value[i] - value[i - 1]) * (t - at[i - 1])) / (at[i] - at[i - 1]);
  }, 0);
const times = Array.from({ length: 900 }, (_, i) => (i + 0.5) / 900);
const top = (bend: (link: number) => Track) => Math.max(...times.map((t) => tip(bend, t)));

it("bütün hareketler sıralı ilerler ve başa sarınca sıçramaz", () => {
  const tracks = each.flatMap(([w, link]) => [
    trotBend(w, link),
    ...SIDES.flatMap((side) => [
      ...MOODS.map((mood) => idleBend(mood, side, w, link)),
      ...GESTURES.map((gesture) => actBend(gesture, side, w, link)),
    ]),
  ]);
  for (const [at, degrees] of tracks) {
    expect(degrees).toHaveLength(at.length);
    expect([at[0], at[at.length - 1]]).toEqual([0, 1]);
    expect(at.every((t, i) => !i || t > at[i - 1])).toBe(true);
    expect(degrees.every(Number.isFinite)).toBe(true);
    expect(Math.abs(degrees[0] - degrees[degrees.length - 1])).toBeLessThan(1.5);
  }
});

it("aynı yandaki bıyıklar topluca değil, ayrı anlarda ve ayrı açılarla oynar", () => {
  for (const side of SIDES) {
    const path = [0, 1, 2].map((w) => times.map((t) => tip((link) => idleBend("idle", side, w, link), t)));
    for (const [a, b] of [
      [0, 1],
      [1, 2],
      [0, 2],
    ])
      expect(Math.max(...times.map((_, i) => Math.abs(path[a][i] - path[b][i])))).toBeGreaterThan(8);
  }
});

it("ucu dibinden geç gelir: kalkarken bıyık kıvrılır", () => {
  const [at, root] = actBend("sniff", "right", 0, 0);
  const first = at[root.findIndex((d) => d > 5)];
  // Dibi kalkarken uç eklemi geride, aşağı kıvrık.
  expect(tip((link) => (link === 1 ? actBend("sniff", "right", 0, 1) : FLAT), first)).toBeLessThan(-2);
});

it("seğirmesi küçük kedide seçilir, uykuda azdır; hiçbir hareket taşkın değildir", () => {
  for (const side of SIDES) {
    expect(top((link) => idleBend("idle", side, 0, link))).toBeGreaterThan(14);
    expect(top((link) => idleBend("sleep", side, 0, link))).toBeLessThan(14);
    for (const gesture of GESTURES) expect(top((link) => actBend(gesture, side, 0, link))).toBeLessThan(45);
  }
});

it("kutuda uyanıp esnerken açılır, silkelenirken titrer", () => {
  const act = (second: number) => tip((link) => actBend("box", "right", 0, link), second / 21);
  const range = (from: number, to: number) => {
    const all = Array.from({ length: 60 }, (_, i) => act(from + ((to - from) * i) / 60));
    return Math.max(...all) - Math.min(...all);
  };
  expect(range(13.3, 14.2)).toBeGreaterThan(15);
  expect(range(9, 10.4)).toBeLessThan(4);
});

it("bıyıklar her yüzde ve her jestte bir çifttir", async () => {
  const pair = () => screen.queryAllByTestId(/^momo-whiskers-/, { includeHiddenElements: true });
  await render(<MomoCat size={84} />);
  for (const mood of ["happy", "sleep", "cross"] as const) {
    await screen.rerender(<MomoCat size={84} mood={mood} />);
    expect(pair()).toHaveLength(2);
  }
  await screen.rerender(<MomoCat size={84} act={{ gesture: "sniff", at: new Animated.Value(0.26) }} />);
  expect(pair()).toHaveLength(2);
});

it("jest bitince parçalar canlı değere bağlı kalır: iPhone yarıda kesilen jestte gövdeyi görünmez bırakmasın", async () => {
  const at = new Animated.Value(0.4);
  const { rerender } = await render(<MomoCat size={84} act={{ gesture: "box", at }} />);
  const bound = jest.spyOn(Animated.Value.prototype, "interpolate");
  await rerender(<MomoCat size={84} />);
  // Bitmiş jestin değerine bağlı hiçbir şey kalmaz; gövde ve baş tam görünür, yüz düz bakar.
  expect(bound.mock.contexts).not.toContain(at);
  const tracks = bound.mock.calls.map(([config]) => JSON.stringify(config.outputRange));
  expect(tracks.filter((track) => track === "[1,1]").length).toBeGreaterThanOrEqual(3);
  expect(tracks).toContain('["0deg","0deg"]');
  bound.mockRestore();
});
