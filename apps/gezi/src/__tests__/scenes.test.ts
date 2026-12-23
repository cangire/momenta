import { CITIES } from "@/data/cities";
import { SCENES } from "@/data/scenes";

// Çizimlerdeki tek degrade kimliği "g": CityArt onu şehre özel yapar.
it("çizimlerde tek degrade var", () => {
  for (const c of CITIES) expect(SCENES[c.id].match(/ id="/g)).toHaveLength(1);
});
