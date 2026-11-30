import { assertEquals } from "jsr:@std/assert@1";
import { boardgameItem, parseThings } from "./bgg.ts";

const XML = `<?xml version="1.0" encoding="utf-8"?><items termsofuse="https://boardgamegeek.com/xmlapi/termsofuse">
<item type="boardgame" id="13">
  <thumbnail>https://cf.geekdo-images.com/t.jpg</thumbnail>
  <image>https://cf.geekdo-images.com/i.jpg</image>
  <name type="primary" sortindex="1" value="CATAN" />
  <name type="alternate" sortindex="1" value="Catan &amp; Co" />
  <description>Trade, build &amp; settle.&#10;&#10;Classic.</description>
  <yearpublished value="1995" />
  <minplayers value="3" />
  <maxplayers value="4" />
  <playingtime value="120" />
  <minplaytime value="60" />
  <maxplaytime value="120" />
  <minage value="10" />
  <link type="boardgamecategory" id="1021" value="Economic" />
  <link type="boardgamecategory" id="1026" value="Negotiation" />
  <link type="boardgamedesigner" id="11" value="Klaus Teuber" />
  <link type="boardgameartist" id="12" value="(Uncredited)" />
  <link type="boardgamepublisher" id="37" value="KOSMOS" />
  <statistics page="1"><ratings>
    <usersrated value="120000" /><average value="7.08" /><bayesaverage value="6.9" />
    <ranks><rank type="subtype" id="1" name="boardgame" friendlyname="Board Game Rank" value="550" bayesaverage="6.9" />
    <rank type="family" id="5497" name="strategygames" friendlyname="Strategy Game Rank" value="400" bayesaverage="6.8" /></ranks>
    <averageweight value="2.2981" />
  </ratings></statistics>
</item></items>`;

Deno.test("parseThings: BGG thing yanıtı", () => {
  const [t] = parseThings(XML);
  assertEquals(t.id, 13);
  assertEquals(t.title, "CATAN");
  assertEquals(t.year, 1995);
  assertEquals(t.overview, "Trade, build & settle.\n\nClassic.");
  assertEquals(t.genres, ["Ekonomi", "Pazarlık"]);
  assertEquals([t.minPlayers, t.maxPlayers, t.minMinutes, t.maxMinutes, t.minAge], [3, 4, 60, 120, 10]);
  assertEquals(t.rank, 550);
  assertEquals(t.rating, 7.08);
  assertEquals(t.ratings, 120000);
  assertEquals(t.designers, ["Klaus Teuber"]);
  assertEquals(t.artists, []);
});

Deno.test("boardgameItem: katalog kaydı", () => {
  const item = boardgameItem(parseThings(XML)[0]);
  assertEquals(item.external_id, "boardgame:13");
  assertEquals(item.type, "boardgame");
  assertEquals(item.metadata.weight, 2.3);
  assertEquals(item.metadata.vote_average, 7.1);
  assertEquals(item.metadata.publisher, "KOSMOS");
});
