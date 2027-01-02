import { render, screen } from "@testing-library/react-native";

import { EmptyLibrary } from "@/components/empty-library";
import { t } from "@/lib/i18n";

const mockHrefs: string[] = [];
jest.mock("expo-router", () => ({
  Link: ({ href, children }: { href: string; children: unknown }) => {
    mockHrefs.push(href);
    return children;
  },
}));

it("boş kütüphanede rehber, zevk seçimi ve iki aktarma yolu sunar", async () => {
  await render(<EmptyLibrary />);
  expect(screen.getByText(t("library.empty"))).toBeTruthy();
  expect(screen.getByText(t("library.startTaste"))).toBeTruthy();
  expect(screen.getByText(t("library.importVideo"))).toBeTruthy();
  expect(screen.getByText(t("library.importMusic"))).toBeTruthy();
  expect(screen.getByText(t("library.startGuide"))).toBeTruthy();
  expect(mockHrefs).toEqual(["/guide?topic=library", "/taste", "/video-import", "/music-import"]);
});
