import { render, screen } from "@testing-library/react-native";
import { Animated } from "react-native";

import { MomoCat } from "@/components/momo-cat";
import { ACTS, DREAM, WHISKS } from "@/components/momo-whiskers";
import { SQUINT } from "@/lib/momo-face";
import { SNEEZE } from "@/lib/momo-flight";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/reduced-motion", () => ({ useReducedMotion: () => true }));

it("bıyık hareketleri baştan sona sıralı ilerler, düz başlar ve düz biter", () => {
  for (const [at, degrees] of [...Object.values(WHISKS), DREAM, ...Object.values(ACTS)]) {
    expect(degrees).toHaveLength(at.length);
    expect([at[0], at[at.length - 1]]).toEqual([0, 1]);
    expect(at.every((t, i) => !i || t > at[i - 1])).toBe(true);
    expect(degrees[0]).toBeCloseTo(0);
    expect(degrees[degrees.length - 1]).toBeCloseTo(0);
    expect(Math.max(...degrees.map(Math.abs))).toBeLessThanOrEqual(26);
  }
});

it("kendi kendine az kıpırdar: turun çoğunda durur, uykuda tek ve küçük seğirir", () => {
  const moving = ([at, degrees]: (typeof WHISKS)["left"]) =>
    at.reduce((sum, t, i) => (i && (degrees[i] || degrees[i - 1]) ? sum + t - at[i - 1] : sum), 0);
  for (const side of [WHISKS.left, WHISKS.right]) expect(moving(side)).toBeLessThan(0.15);
  expect(moving(DREAM)).toBeLessThan(0.05);
});

it("seğirmesi küçük kedide de seçilir, uykudaki daha azdır", () => {
  for (const [, degrees] of [WHISKS.left, WHISKS.right, ACTS.sniff!])
    expect(Math.max(...degrees)).toBeGreaterThanOrEqual(14);
  expect(Math.max(...DREAM[1])).toBeLessThan(10);
});

it("en çok hapşırırken savrulur, esnerken ağız açıkken gerilir", () => {
  const [at, degrees] = ACTS.chase!;
  expect(Math.abs(at[degrees.indexOf(Math.max(...degrees))] - SNEEZE)).toBeLessThan(0.02);
  const [when, wide] = ACTS.yawn!;
  const top = when[wide.indexOf(Math.max(...wide))];
  expect(top).toBeGreaterThan(SQUINT.yawn!.shut[2]);
  expect(top).toBeLessThan(SQUINT.yawn!.shut[3]);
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
