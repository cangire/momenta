import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { ReviewComposer } from "@/components/reviews-section";
import { t } from "@/lib/i18n";

jest.mock("expo-router", () => ({ Link: ({ children }: { children: unknown }) => children }));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "u1" } } }) }));
jest.mock("@/lib/library", () => ({ getLibraryEntry: jest.fn(), saveLibraryEntry: jest.fn() }));
jest.mock("@/lib/reviews", () => ({ listReviews: jest.fn(), saveReview: jest.fn(), deleteReview: jest.fn() }));
jest.mock("@/lib/social", () => ({ getBlockedIds: jest.fn() }));
jest.mock("@/lib/spoiler", () => ({ checkSpoiler: jest.fn(() => Promise.resolve({ spoiler: false, reason: "" })) }));
jest.mock("@/components/report-sheet", () => ({ ReportSheet: () => null }));
jest.mock("@/components/review-thread", () => ({ ReviewThread: () => null }));

const star = (n: number) => screen.queryByLabelText(t("ratingPicker.label", { rating: n }));

it("puan varsayılan olarak yorum yazarken de seçilebilir (ör. hızlı yorum penceresi)", async () => {
  await render(<ReviewComposer initial={null} initialRating={null} onSubmit={jest.fn()} />);
  expect(star(7)).toBeTruthy();
});

it("puan üstte zaten soruluyorsa yorumda tekrar sorulmaz; gönderilen puan değişmez", async () => {
  const onSubmit = jest.fn(() => Promise.resolve());
  await render(<ReviewComposer initial={null} initialRating={9} showRating={false} onSubmit={onSubmit} />);
  expect(star(7)).toBeNull();
  expect(screen.queryByText(t("reviewsSection.yourRatingValue", { rating: 9 }))).toBeNull();
  await act(async () =>
    fireEvent.changeText(screen.getByPlaceholderText(t("reviewsSection.placeholder")), "Çok iyiydi"),
  );
  await act(async () => fireEvent.press(screen.getByText(t("common.send"))));
  expect(onSubmit).toHaveBeenCalledWith({ body: "Çok iyiydi", hasSpoiler: false, rating: 9 });
});
