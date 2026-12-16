import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  checkFeedbackPrompt,
  isDue,
  moodKind,
  recordDay,
  snoozed,
  snoozeFeedbackPrompt,
  SNOOZE_ANSWER_DAYS,
  SNOOZE_DISMISS_DAYS,
} from "@/lib/feedback-prompt";

const day = (d: number) => new Date(Date.UTC(2026, 11, d, 12));

beforeEach(() => AsyncStorage.clear());

describe("recordDay / isDue", () => {
  it("aynı gün iki kez sayılmaz; 3 farklı günden sonra sorulur", () => {
    let s = recordDay({ days: [] }, day(1));
    s = recordDay(s, day(1));
    expect(s.days).toEqual(["2026-12-01"]);
    expect(isDue(s, day(1))).toBe(false);
    s = recordDay(recordDay(s, day(3)), day(7));
    expect(isDue(s, day(7))).toBe(true);
  });
  it("en fazla 3 gün tutar", () => {
    let s = { days: [] as string[] };
    for (const d of [1, 2, 3, 4, 5]) s = recordDay(s, day(d));
    expect(s.days).toEqual(["2026-12-03", "2026-12-04", "2026-12-05"]);
  });
  it("ertelemeden sonra süre dolmadan sorulmaz, dolunca yeniden 3 gün gerekir", () => {
    const s = snoozed(day(1), SNOOZE_DISMISS_DAYS);
    const busy = { ...s, days: ["a", "b", "c"] };
    expect(isDue(busy, day(10))).toBe(false);
    expect(isDue(s, new Date(Date.UTC(2027, 0, 5)))).toBe(false);
    expect(isDue(busy, new Date(Date.UTC(2027, 0, 5)))).toBe(true);
  });
});

describe("checkFeedbackPrompt / snoozeFeedbackPrompt", () => {
  it("cihazda kullanıcı başına sayar; kapatınca 30, cevaplayınca 60 gün susar", async () => {
    expect(await checkFeedbackPrompt("u1", day(1))).toBe(false);
    expect(await checkFeedbackPrompt("u1", day(2))).toBe(false);
    expect(await checkFeedbackPrompt("u2", day(3))).toBe(false);
    expect(await checkFeedbackPrompt("u1", day(3))).toBe(true);

    await snoozeFeedbackPrompt("u1", false, day(3));
    const dismissed = JSON.parse((await AsyncStorage.getItem("momenta.feedbackPrompt:u1"))!);
    expect(new Date(dismissed.nextAt).getTime() - day(3).getTime()).toBe(SNOOZE_DISMISS_DAYS * 86_400_000);
    expect(await checkFeedbackPrompt("u1", day(4))).toBe(false);

    await snoozeFeedbackPrompt("u1", true, day(4));
    const answered = JSON.parse((await AsyncStorage.getItem("momenta.feedbackPrompt:u1"))!);
    expect(new Date(answered.nextAt).getTime() - day(4).getTime()).toBe(SNOOZE_ANSWER_DAYS * 86_400_000);
  });
  it("bozuk kayıt sıfırdan başlar", async () => {
    await AsyncStorage.setItem("momenta.feedbackPrompt:u1", "{bozuk");
    expect(await checkFeedbackPrompt("u1", day(1))).toBe(false);
  });
});

it("moodKind: sorun varsa hata, diğerleri öneri", () => {
  expect(moodKind("bad")).toBe("bug");
  expect(moodKind("love")).toBe("idea");
  expect(moodKind("ok")).toBe("idea");
});
