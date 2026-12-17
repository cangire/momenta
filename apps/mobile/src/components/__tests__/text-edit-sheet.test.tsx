import { fireEvent, render, screen } from "@testing-library/react-native";

import { TextEditSheet } from "@/components/meme-editor/text-edit-sheet";

it("yazı değişir; Bitti ile kapanır", async () => {
  const onChange = jest.fn();
  const onClose = jest.fn();
  await render(<TextEditSheet value="Merhaba" onChange={onChange} onClose={onClose} maxLength={140} />);
  await fireEvent.changeText(screen.getByTestId("text-edit-input"), "Selam");
  expect(onChange).toHaveBeenCalledWith("Selam");
  await fireEvent.press(screen.getByRole("button"));
  expect(onClose).toHaveBeenCalledWith(false);
});

it("boş bırakılırsa kapanırken silinmesi istenir", async () => {
  const onClose = jest.fn();
  await render(<TextEditSheet value="  " onChange={() => {}} onClose={onClose} maxLength={140} />);
  await fireEvent.press(screen.getByRole("button"));
  expect(onClose).toHaveBeenCalledWith(true);
});
