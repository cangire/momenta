import { releaseTarget, tallMaxWidth } from "@/components/reels/helpers";

describe("releaseTarget", () => {
  const H = 800;
  it("iOS hedefi verirse o sayfa", () => {
    expect(releaseTarget(900, 1, 1600, H, 5)).toBe(2);
    expect(releaseTarget(700, 1, 0, H, 5)).toBe(0);
  });
  it("hedef yoksa: %15'ten fazla kaydırıldıysa o yönde bir sayfa", () => {
    expect(releaseTarget(800 + 200, 1, undefined, H, 5)).toBe(2);
    expect(releaseTarget(800 - 200, 1, undefined, H, 5)).toBe(0);
  });
  it("az kaydırıldıysa başlanan sayfa", () => {
    expect(releaseTarget(800 + 50, 1, undefined, H, 5)).toBe(1);
  });
  it("listenin dışına çıkmaz", () => {
    expect(releaseTarget(-300, 0, undefined, H, 5)).toBe(0);
    expect(releaseTarget(4000 + 300, 5, undefined, H, 5)).toBe(5);
    expect(releaseTarget(0, 0, 4800, H, 3)).toBe(3);
  });
});

describe("tallMaxWidth", () => {
  it("tam ekranda da iki yanda ok sığacak boşluk kalır", () => {
    const side = (full: boolean) => (390 - tallMaxWidth(390, full)) / 2;
    expect(side(true)).toBeGreaterThanOrEqual(34);
    expect(side(false)).toBeGreaterThan(side(true));
  });
});
