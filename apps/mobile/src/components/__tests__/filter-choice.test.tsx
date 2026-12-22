import { fireEvent, render, screen } from "@testing-library/react-native";

import { FilterChoice, type FilterOption } from "@/components/filter-choice";

const options = (n: number): FilterOption<string>[] =>
  Array.from({ length: n }, (_, i) => ({ key: `k${i}`, label: i ? `Tür ${i}` : "Tümü", count: i }));

it("az seçenek düğme olarak görünür; dokununca seçer", async () => {
  const onChange = jest.fn();
  await render(<FilterChoice title="Tür" options={options(3)} value="k0" onChange={onChange} />);
  expect(screen.getByRole("button", { name: /Tümü/, selected: true })).toBeTruthy();
  await fireEvent.press(screen.getByText("Tür 2 2"));
  expect(onChange).toHaveBeenCalledWith("k2");
});

it("çok seçenek tek düğmede toplanır; pencereden seçilir ve pencere kapanır", async () => {
  const onChange = jest.fn();
  const view = await render(<FilterChoice title="Tür" options={options(9)} value="k0" onChange={onChange} />);
  expect(screen.queryByText("Tür 7")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Tür: Tümü" }));
  await fireEvent.press(screen.getByText("Tür 7"));
  expect(onChange).toHaveBeenCalledWith("k7");
  expect(screen.queryByText("Tür 3")).toBeNull();
  await view.rerender(<FilterChoice title="Tür" options={options(9)} value="k7" onChange={onChange} />);
  // Seçim düğmenin üstünde yazar.
  expect(screen.getByText("Tür 7")).toBeTruthy();
});
