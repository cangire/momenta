import { useColorScheme } from "react-native";

const light = {
  bg: "#D9E6DC",
  surface: "#C6D8CB",
  line: "#A3BDAD",
  ink: "#10322A",
  muted: "#3A5A50",
  accent: "#9C2F0C",
  fill: "#F2946B",
  onFill: "#10322A",
  ok: "#0A5C35",
};
export type Colors = typeof light;
const dark: Colors = {
  bg: "#1A080D",
  surface: "#2D131B",
  line: "#472631",
  ink: "#FBEFEA",
  muted: "#CFA5A3",
  accent: "#FF7A4F",
  fill: "#B93C1A",
  onFill: "#FFFFFF",
  ok: "#34D399",
};
export const HEADING = "BricolageGrotesque_800ExtraBold";
export const useColors = (): Colors => (useColorScheme() === "dark" ? dark : light);
