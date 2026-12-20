import { render, screen } from "@testing-library/react-native";

import { PurchaseInfo } from "@/components/purchase-info";
import { t } from "@/lib/i18n";
import { legalData } from "@/lib/legal";

jest.mock("expo-router", () => ({ Link: ({ children }: { children: unknown }) => children }));

it("satıcıyı, iletişimi, vergiyi, iadeyi ve şikâyet yolunu gösterir", async () => {
  const { controller, contact } = legalData();
  await render(<PurchaseInfo />);
  expect(screen.getByText(t("purchaseInfo.seller", { controller, contact }))).toBeTruthy();
  expect(screen.getByText(t("purchaseInfo.terms"))).toBeTruthy();
  expect(screen.getByText(t("purchaseInfo.complaints", { contact }))).toBeTruthy();
  expect(screen.getByText(legalData().docs.terms.title)).toBeTruthy();
});

it("bağlantılar istenmezse yalnızca bilgileri gösterir", async () => {
  await render(<PurchaseInfo links={false} />);
  expect(screen.queryByText(legalData().docs.terms.title)).toBeNull();
});
