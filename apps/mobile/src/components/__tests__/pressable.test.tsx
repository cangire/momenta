import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";

import { Pressable } from "@/components/pressable";

const opacity = () => StyleSheet.flatten(screen.getByTestId("b").props.style)?.opacity;
const down = () =>
  act(async () => fireEvent(screen.getByTestId("b"), "responderGrant", { persist() {}, nativeEvent: {} }));

it("basılıyken solar", async () => {
  await render(
    <Pressable testID="b" onPress={() => {}} style={{ padding: 4 }}>
      <Text>Kaydet</Text>
    </Pressable>,
  );
  expect(opacity()).toBeUndefined();
  await down();
  expect(opacity()).toBe(0.7);
});

it("soluk duran düğme basınca parlamaz, daha da solar", async () => {
  await render(<Pressable testID="b" onPress={() => {}} style={[{ padding: 4 }, { opacity: 0.5 }]} />);
  await down();
  expect(opacity()).toBeCloseTo(0.35);
});

it("kendi tepkisini veren düğmeye karışmaz", async () => {
  await render(<Pressable testID="b" onPress={() => {}} style={({ pressed }) => pressed && { opacity: 0.9 }} />);
  await down();
  expect(opacity()).toBe(0.9);
});

it.each([{ accessible: false }, { feedback: false }])("pencere perdesi ve tam ekran görüntü solmaz: %j", async (p) => {
  await render(<Pressable testID="b" onPress={() => {}} style={{ flex: 1 }} {...p} />);
  await down();
  expect(opacity()).toBeUndefined();
});
