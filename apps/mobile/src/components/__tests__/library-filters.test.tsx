import { fireEvent, render, screen } from "@testing-library/react-native";

import { FilterButton } from "@/components/library-filters";

const options = [
  { key: "all", label: "Tümü", count: 3 },
  { key: "movie", label: "Film", count: 2 },
  { key: "book", label: "Kitap", count: 1 },
];

it("tür düğmesi basınca bütün türleri sayılarıyla gösterir; seçince kapanır", async () => {
  const onChange = jest.fn();
  await render(<FilterButton title="Tür" icon="apps-outline" options={options} value="all" onChange={onChange} />);
  expect(screen.queryByText("Kitap")).toBeNull();
  await fireEvent.press(screen.getByText("Tür"));
  expect(screen.getByText("Film")).toBeTruthy();
  await fireEvent.press(screen.getByText("Kitap"));
  expect(onChange).toHaveBeenCalledWith("book");
  expect(screen.queryByText("Film")).toBeNull();
});

it("seçili tür düğmenin üstünde yazar", async () => {
  await render(<FilterButton title="Tür" icon="apps-outline" options={options} value="book" onChange={jest.fn()} />);
  expect(screen.getByText("Kitap")).toBeTruthy();
  expect(screen.getByLabelText("Tür: Kitap")).toBeTruthy();
});
