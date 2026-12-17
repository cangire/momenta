import { installWebAlert, webAlert } from "@/lib/web-alert";

const dialogs = (answers: boolean[] = []) => ({
  alert: jest.fn(),
  confirm: jest.fn(() => answers.shift() ?? false),
});

it("tek düğme: tarayıcı uyarısı, sonra düğmenin işi", () => {
  const d = dialogs();
  const ok = jest.fn();
  webAlert("Gönderildi", "Özetin gitti.", [{ text: "Tamam", onPress: ok }], d);
  expect(d.alert).toHaveBeenCalledWith("Gönderildi\n\nÖzetin gitti.");
  expect(ok).toHaveBeenCalled();
});

it("iptal + eylem: onaylanırsa eylem (çıkış yap)", () => {
  const d = dialogs([true]);
  const signOut = jest.fn();
  const cancel = jest.fn();
  webAlert(
    "Çıkış yap",
    "Emin misin?",
    [
      { text: "Vazgeç", style: "cancel", onPress: cancel },
      { text: "Çıkış yap", style: "destructive", onPress: signOut },
    ],
    d,
  );
  expect(d.confirm).toHaveBeenCalledWith("Çıkış yap\n\nEmin misin?");
  expect(signOut).toHaveBeenCalled();
  expect(cancel).not.toHaveBeenCalled();
});

it("iptal + eylem: vazgeçilirse eylem çalışmaz", () => {
  const d = dialogs([false]);
  const del = jest.fn();
  webAlert(
    "Sil?",
    undefined,
    [
      { text: "Vazgeç", style: "cancel" },
      { text: "Sil", onPress: del },
    ],
    d,
  );
  expect(del).not.toHaveBeenCalled();
});

it("iptal stili yoksa ilk düğme iptal sayılır", () => {
  const d = dialogs([true]);
  const ok = jest.fn();
  const go = jest.fn();
  webAlert(
    "Gönderildi",
    undefined,
    [
      { text: "Tamam", onPress: ok },
      { text: "Gruba git", onPress: go },
    ],
    d,
  );
  expect(go).toHaveBeenCalled();
  expect(ok).not.toHaveBeenCalled();
});

it("birden çok eylem sırayla sorulur, ilk onaylanan çalışır", () => {
  const d = dialogs([false, true]);
  const a = jest.fn();
  const b = jest.fn();
  webAlert(
    "Ne yapılsın?",
    undefined,
    [
      { text: "Vazgeç", style: "cancel" },
      { text: "Sil", onPress: a },
      { text: "Arşivle", onPress: b },
    ],
    d,
  );
  expect(d.confirm).toHaveBeenNthCalledWith(2, "Ne yapılsın?\n\nArşivle?");
  expect(a).not.toHaveBeenCalled();
  expect(b).toHaveBeenCalled();
});

it("installWebAlert Alert.alert'i değiştirir", () => {
  const target = { alert: () => {} };
  installWebAlert(target);
  const confirm = jest.fn(() => false);
  Object.assign(globalThis, { window: { alert: jest.fn(), confirm } });
  (target.alert as (t: string, m?: string, b?: { text: string; style?: "cancel" }[]) => void)("x", "y", [
    { text: "a", style: "cancel" },
    { text: "b" },
  ]);
  expect(confirm).toHaveBeenCalledWith("x\n\ny");
});
