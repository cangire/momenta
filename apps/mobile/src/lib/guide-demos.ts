import type Ionicons from "@expo/vector-icons/Ionicons";

import { t } from "@/lib/i18n";
import { creationKindLabels } from "@/lib/labels";

type Icon = keyof typeof Ionicons.glyphMap;

/** Canlandırmadaki tek parça. `tap`: parmağın dokunduğu yer (çiplerde kaçıncı çip). */
export type DemoItem =
  | { kind: "row"; icon: Icon; title: string; sub?: string; mark?: Icon; tap?: boolean }
  | { kind: "chips"; labels: string[]; on?: number[]; tap?: number }
  | { kind: "button"; label: string; icon?: Icon; on?: boolean; tap?: boolean }
  | { kind: "bubble"; text: string; mine?: boolean; hidden?: boolean }
  | { kind: "note"; title: string; body?: string }
  | { kind: "posters"; count: number }
  | { kind: "stars"; value: number }
  | { kind: "progress"; value: number }
  | { kind: "days"; marks: Record<number, Icon> }
  | { kind: "scene"; icon: Icon; text?: string; swipe?: boolean };

export interface DemoStep {
  caption: string;
  items: DemoItem[];
}

/** Rehberdeki canlandırmalar. Eser ve kişi adları uydurma: gerçek kapak ya da ad kullanılmaz. */
export function guideDemo(topic: string): DemoStep[] | null {
  const film = (extra?: { mark?: Icon; tap?: boolean }): DemoItem => ({
    kind: "row",
    icon: "film",
    title: t("guideDemo.film"),
    sub: t("guideDemo.filmSub"),
    ...extra,
  });
  const person = (name: string, mark?: Icon, tap?: boolean): DemoItem => ({
    kind: "row",
    icon: "person",
    title: name,
    mark,
    tap,
  });
  const artist: DemoItem = {
    kind: "row",
    icon: "musical-notes",
    title: t("guideDemo.artist"),
    sub: t("guideDemo.artistSub"),
  };
  const friend = t("guideDemo.friend");

  switch (topic) {
    case "library":
      return [
        {
          caption: t("guideDemo.library1"),
          items: [
            film(),
            {
              kind: "chips",
              labels: [t("guideDemo.watched"), t("guideDemo.watching"), t("guideDemo.want")],
              tap: 2,
            },
          ],
        },
        {
          caption: t("guideDemo.library2"),
          items: [
            { kind: "chips", labels: [t("guideDemo.want")], on: [0] },
            { kind: "posters", count: 4 },
          ],
        },
        { caption: t("guideDemo.library3"), items: [film({ mark: "checkmark-circle" }), { kind: "stars", value: 4 }] },
      ];
    case "discover":
      return [
        {
          caption: t("guideDemo.discover1"),
          items: [
            { kind: "row", icon: "search", title: t("guideDemo.discoverSearch") },
            { kind: "button", icon: "options", label: t("guideDemo.discoverButton"), tap: true },
          ],
        },
        {
          caption: t("guideDemo.discover2"),
          items: [
            { kind: "chips", labels: [t("guideDemo.anime"), t("guideDemo.manga")], on: [0] },
            { kind: "chips", labels: [t("guideDemo.year"), t("guideDemo.min")], on: [0], tap: 1 },
          ],
        },
        {
          caption: t("guideDemo.discover3"),
          items: [
            { kind: "posters", count: 4 },
            { kind: "posters", count: 4 },
          ],
        },
      ];
    case "assistant":
      return [
        {
          caption: t("guideDemo.assistant1"),
          items: [{ kind: "bubble", text: t("guideDemo.assistantAsk"), mine: true }],
        },
        {
          caption: t("guideDemo.assistant2"),
          items: [
            { kind: "row", icon: "film", title: t("guideDemo.film2"), sub: t("guideDemo.assistantWhy"), tap: true },
            film(),
          ],
        },
        {
          caption: t("guideDemo.assistant3"),
          items: [film({ mark: "checkmark-circle" }), { kind: "stars", value: 5 }],
        },
      ];
    case "calendar":
      return [
        { caption: t("guideDemo.calendar1"), items: [{ kind: "days", marks: { 3: "film", 8: "game-controller" } }] },
        {
          caption: t("guideDemo.calendar2"),
          items: [artist, { kind: "button", icon: "ticket", label: t("concert.going"), tap: true }],
        },
        {
          caption: t("guideDemo.calendar3"),
          items: [
            { kind: "days", marks: { 3: "film", 8: "game-controller", 11: "ticket" } },
            { kind: "note", title: t("guideDemo.calendarNote") },
          ],
        },
      ];
    case "recommend":
      return [
        {
          caption: t("guideDemo.recommend1"),
          items: [film(), { kind: "button", icon: "paper-plane", label: t("guideDemo.recommendButton"), tap: true }],
        },
        {
          caption: t("guideDemo.recommend2"),
          items: [person(friend, "ellipse-outline", true), person(t("guideDemo.friend2"), "ellipse-outline")],
        },
        {
          caption: t("guideDemo.recommend3"),
          items: [
            film(),
            { kind: "bubble", text: t("guideDemo.recommendMsg"), mine: true },
            { kind: "bubble", text: t("guideDemo.recommendReply") },
          ],
        },
      ];
    case "groups":
      return [
        {
          caption: t("guideDemo.groups1"),
          items: [{ kind: "button", icon: "add", label: t("guideDemo.groupsNew"), tap: true }],
        },
        {
          caption: t("guideDemo.groups2"),
          items: [
            { kind: "bubble", text: t("guideDemo.groupsMsg") },
            { kind: "bubble", text: t("guideDemo.groupsSpoiler"), mine: true, hidden: true },
          ],
        },
        {
          caption: t("guideDemo.groups3"),
          items: [
            { kind: "row", icon: "film", title: t("guideDemo.groupsName"), sub: t("guideDemo.groupsWhen") },
            { kind: "chips", labels: [t("guideDemo.yes"), t("guideDemo.maybe"), t("guideDemo.no")], tap: 0 },
          ],
        },
        {
          caption: t("guideDemo.groups4"),
          items: [{ kind: "note", title: t("guideDemo.groupsSoon"), body: t("guideDemo.groupsWhen") }],
        },
      ];
    case "social":
      return [
        {
          caption: t("guideDemo.social1"),
          items: [person(friend), { kind: "button", label: t("guideDemo.follow"), icon: "person-add", tap: true }],
        },
        {
          caption: t("guideDemo.social2"),
          items: [person(t("guideDemo.socialDid")), film(), { kind: "stars", value: 4 }],
        },
        {
          caption: t("guideDemo.social3"),
          items: [
            { kind: "button", icon: "heart", label: t("guideDemo.like"), tap: true },
            { kind: "bubble", text: t("guideDemo.socialReply"), mine: true },
          ],
        },
      ];
    case "lists":
      return [
        {
          caption: t("guideDemo.lists1"),
          items: [{ kind: "button", icon: "add", label: t("guideDemo.listsNew"), tap: true }],
        },
        {
          caption: t("guideDemo.lists2"),
          items: [
            { kind: "row", icon: "list", title: t("guideDemo.listsName"), sub: t("guideDemo.songs") },
            { kind: "button", icon: "clipboard", label: t("guideDemo.listsPaste"), tap: true },
          ],
        },
        {
          caption: t("guideDemo.lists3"),
          items: [
            { kind: "button", icon: "share-outline", label: t("guideDemo.listsExport"), on: true },
            { kind: "chips", labels: ["Spotify", "YouTube Music"], tap: 0 },
          ],
        },
      ];
    case "voice":
      return [
        {
          caption: t("guideDemo.voice1"),
          items: [{ kind: "row", icon: "chatbubbles", title: t("guideDemo.groupsName"), mark: "mic", tap: true }],
        },
        {
          caption: t("guideDemo.voice2"),
          items: [
            { kind: "row", icon: "person", title: friend, sub: t("guideDemo.voiceIn"), mark: "volume-high" },
            { kind: "button", icon: "mic", label: t("guideDemo.join"), tap: true },
          ],
        },
      ];
    case "invite":
      return [
        {
          caption: t("guideDemo.invite1"),
          items: [{ kind: "button", icon: "gift", label: t("guideDemo.inviteButton"), tap: true }],
        },
        {
          caption: t("guideDemo.invite2"),
          items: [
            { kind: "row", icon: "people", title: friend, sub: t("guideDemo.inviteDone"), mark: "checkmark-circle" },
          ],
        },
      ];
    case "people":
      return [
        {
          caption: t("guideDemo.people1"),
          items: [artist, { kind: "button", icon: "notifications", label: t("guideDemo.follow"), tap: true }],
        },
        { caption: t("guideDemo.people2"), items: [{ kind: "note", title: t("guideDemo.peopleNote") }] },
      ];
    case "listen":
      return [
        {
          caption: t("guideDemo.listen1"),
          items: [
            film(),
            { kind: "chips", labels: [t("guideDemo.subs"), t("guideDemo.rent"), t("guideDemo.buy")], on: [0] },
          ],
        },
        { caption: t("guideDemo.listen2"), items: [{ kind: "note", title: t("guideDemo.listenNote") }] },
        {
          caption: t("guideDemo.listen3"),
          items: [
            {
              kind: "row",
              icon: "musical-note",
              title: t("guideDemo.song"),
              sub: t("guideDemo.preview"),
              mark: "play-circle",
              tap: true,
            },
          ],
        },
      ];
    case "types":
      return [
        {
          caption: t("guideDemo.types1"),
          items: [
            { kind: "row", icon: "book", title: t("guideDemo.typesTitle"), sub: t("guideDemo.typesAt") },
            { kind: "progress", value: 41 / 60 },
            { kind: "button", icon: "checkmark", label: t("guideDemo.typesNext"), tap: true },
          ],
        },
        {
          caption: t("guideDemo.types2"),
          items: [
            { kind: "row", icon: "book", title: t("guideDemo.typesTitle"), sub: t("guideDemo.typesAt2") },
            { kind: "days", marks: { 9: "book" } },
          ],
        },
      ];
    case "reading":
      return [
        {
          caption: t("guideDemo.reading1"),
          items: [
            { kind: "chips", labels: [t("guideDemo.science"), t("guideDemo.ideas"), t("guideDemo.society")], tap: 0 },
          ],
        },
        {
          caption: t("guideDemo.reading2"),
          items: [
            { kind: "row", icon: "document-text", title: t("guideDemo.article"), sub: t("guideDemo.articleSub") },
            { kind: "button", icon: "bookmark", label: t("guideDemo.readLater"), tap: true },
          ],
        },
      ];
    case "reels":
      return [
        { caption: t("guideDemo.reels1"), items: [{ kind: "button", icon: "play-circle", label: "Reels", tap: true }] },
        { caption: t("guideDemo.reels2"), items: [{ kind: "scene", icon: "play", swipe: true }] },
        {
          caption: t("guideDemo.reels3"),
          items: [film(), { kind: "chips", labels: [t("guideDemo.want"), t("guideDemo.send")], tap: 1 }],
        },
      ];
    case "memes":
      return [
        {
          caption: t("guideDemo.memes1"),
          items: [film(), { kind: "button", icon: "happy", label: t("guideDemo.memesButton"), tap: true }],
        },
        {
          caption: t("guideDemo.memes2"),
          items: [{ kind: "scene", icon: "image", text: t("guideDemo.memesText") }],
        },
        {
          caption: t("guideDemo.memesEdit"),
          items: [
            { kind: "scene", icon: "image", text: "😂" },
            { kind: "chips", labels: [t("guideDemo.memesAddText"), "😂", "🔥", "💀"], tap: 1 },
          ],
        },
        {
          caption: t("guideDemo.memes3"),
          items: [
            { kind: "button", icon: "mic", label: t("guideDemo.memesVoice"), on: true },
            { kind: "button", icon: "arrow-up", label: t("guideDemo.share"), tap: true },
          ],
        },
      ];
    case "community":
      return [
        {
          caption: t("guideDemo.communityKind"),
          items: [
            {
              kind: "chips",
              labels: [creationKindLabels().film, creationKindLabels().book, creationKindLabels().music],
              tap: 0,
            },
            { kind: "row", icon: "create", title: t("guideDemo.communityWork") },
          ],
        },
        {
          caption: t("guideDemo.community1"),
          items: [
            { kind: "row", icon: "color-palette", title: t("guideDemo.communityWork") },
            { kind: "button", icon: "arrow-up", label: t("guideDemo.share"), tap: true },
          ],
        },
        {
          caption: t("guideDemo.community2"),
          items: [
            {
              kind: "row",
              icon: "stats-chart",
              title: t("guideDemo.communityWork"),
              sub: t("guideDemo.communityStats"),
            },
            { kind: "bubble", text: t("guideDemo.socialReply") },
          ],
        },
      ];
    case "steam":
      return [
        {
          caption: t("guideDemo.steam1"),
          items: [
            { kind: "row", icon: "logo-steam", title: "Steam" },
            { kind: "button", label: t("guideDemo.connect"), icon: "link", tap: true },
          ],
        },
        {
          caption: t("guideDemo.steam2"),
          items: [
            { kind: "row", icon: "game-controller", title: t("guideDemo.steamDone"), mark: "checkmark-circle" },
            { kind: "posters", count: 4 },
          ],
        },
      ];
    case "video":
      return [
        {
          caption: t("guideDemo.video1"),
          items: [
            { kind: "chips", labels: ["Netflix", "Letterboxd", "IMDb"], on: [0] },
            { kind: "button", icon: "document", label: t("guideDemo.videoFile"), tap: true },
          ],
        },
        {
          caption: t("guideDemo.video2"),
          items: [
            { kind: "row", icon: "checkmark-circle", title: t("guideDemo.videoFound") },
            { kind: "button", icon: "add", label: t("guideDemo.add"), tap: true },
          ],
        },
      ];
    default:
      return null;
  }
}
