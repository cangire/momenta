import { fold } from "@/lib/fold";

it("fold: büyük harf, aksan ve noktasız ı aramayı etkilemez", () => {
  expect(fold("IŞIL Çağrı")).toBe("isil cagri");
  expect(fold("İpek")).toBe("ipek");
});
