import { act, renderHook } from "@testing-library/react-native";
import { Platform } from "react-native";

import { droppedFile, hasFiles, useFileDrop } from "@/lib/file-drop";

// Test ortamında tarayıcı yok: pencere olayları için EventTarget, dosya bağlantısı için sahte URL.
const g = globalThis as unknown as { window?: EventTarget; URL: { createObjectURL?: (f: unknown) => string } };
const fakeFile = { name: "YourLibrary.json" } as File;
const dt = (files: File[], types = files.length ? ["Files"] : ["text/plain"]) =>
  ({ types, files }) as unknown as DataTransfer;
const fire = async (type: string, dataTransfer: DataTransfer) => {
  const e = new Event(type, { cancelable: true }) as Event & { dataTransfer: DataTransfer };
  e.dataTransfer = dataTransfer;
  await act(async () => {
    g.window!.dispatchEvent(e);
  });
  return e;
};

const realOS = Platform.OS;
beforeEach(() => {
  g.window = new EventTarget();
  g.URL.createObjectURL = () => "blob:test";
  Object.defineProperty(Platform, "OS", { value: "web", configurable: true });
});
afterEach(() => {
  Object.defineProperty(Platform, "OS", { value: realOS, configurable: true });
  delete g.window;
});

it("hasFiles / droppedFile", () => {
  expect(hasFiles(dt([fakeFile]))).toBe(true);
  expect(hasFiles(dt([]))).toBe(false);
  expect(hasFiles(null)).toBe(false);
  expect(droppedFile(dt([fakeFile]))).toEqual({ uri: "blob:test", name: "YourLibrary.json", file: fakeFile });
  expect(droppedFile(dt([]))).toBeNull();
});

it("sürüklerken katman açık, bırakınca dosya işlenir", async () => {
  const onFile = jest.fn();
  const { result } = await renderHook(() => useFileDrop(onFile));
  expect(result.current).toBe(false);

  const enter = await fire("dragenter", dt([fakeFile]));
  expect(enter.defaultPrevented).toBe(true);
  expect(result.current).toBe(true);
  // Tarayıcı dosyayı kendisi açmasın.
  expect((await fire("dragover", dt([fakeFile]))).defaultPrevented).toBe(true);

  await fire("drop", dt([fakeFile]));
  expect(result.current).toBe(false);
  expect(onFile).toHaveBeenCalledWith({ uri: "blob:test", name: "YourLibrary.json", file: fakeFile });
});

it("alt öğeler arasında gezinirken katman kapanmaz; pencereden çıkınca kapanır", async () => {
  const { result } = await renderHook(() => useFileDrop(jest.fn()));
  await fire("dragenter", dt([fakeFile]));
  await fire("dragenter", dt([fakeFile])); // alt öğeye girdi
  await fire("dragleave", dt([fakeFile])); // üst öğeden çıktı
  expect(result.current).toBe(true);
  await fire("dragleave", dt([fakeFile]));
  expect(result.current).toBe(false);
});

it("dosya olmayan sürükleme (metin) ve kapalıyken bırakma yok sayılır", async () => {
  const onFile = jest.fn();
  const { result, rerender } = await renderHook(({ on }: { on: boolean }) => useFileDrop(onFile, on), {
    initialProps: { on: true },
  });
  expect((await fire("dragenter", dt([]))).defaultPrevented).toBe(false);
  expect(result.current).toBe(false);

  await rerender({ on: false });
  await fire("dragenter", dt([fakeFile]));
  await fire("drop", dt([fakeFile]));
  expect(result.current).toBe(false);
  expect(onFile).not.toHaveBeenCalled();
});

it("telefonda dinleyici kurulmaz", async () => {
  Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
  const onFile = jest.fn();
  const { result } = await renderHook(() => useFileDrop(onFile));
  await fire("dragenter", dt([fakeFile]));
  await fire("drop", dt([fakeFile]));
  expect(result.current).toBe(false);
  expect(onFile).not.toHaveBeenCalled();
});
