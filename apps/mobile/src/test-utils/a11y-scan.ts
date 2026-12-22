import ts from "typescript";

// Uygulama tsconfig'inde Node tipleri yok: yalnızca gereken kadarı.
/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require("fs") as {
  readdirSync(p: string, o: { withFileTypes: true }): { name: string; isDirectory(): boolean }[];
  readFileSync(p: string, enc: "utf8"): string;
};
const path = require("path") as { join(...parts: string[]): string; relative(from: string, to: string): string };
/* eslint-enable @typescript-eslint/no-require-imports */

/**
 * Ekran okuyucuya adı söylenmeyen düğmeleri bulur: etiketi (accessibilityLabel) olmayan ve içinde yazı yerine
 * yalnızca simge / resim bulunan Pressable'lar. VoiceOver bunları yalnızca "düğme" diye okur.
 * İçinde yazı (Text) ya da ne çizdiği bilinmeyen bir bileşen varsa işaretlenmez.
 */

/** Yazı çizmeyen, yalnızca görsel öğeler. */
const VISUAL = new Set([
  "View",
  "Ionicons",
  "MaterialIcons",
  "MaterialCommunityIcons",
  "Image",
  "ActivityIndicator",
  "PosterImage",
  "PersonAvatar",
  "Avatar",
  "LinearGradient",
  "BlurView",
]);
const PRESSABLES = new Set(["Pressable", "ReactionButton", "TouchableOpacity", "TouchableHighlight"]);

export interface Unlabeled {
  file: string;
  line: number;
  icon: string | null;
}

const tagName = (n: ts.JsxOpeningLikeElement) => n.tagName.getText();

function attrs(n: ts.JsxOpeningLikeElement): Set<string> {
  return new Set(
    n.attributes.properties.flatMap((p) =>
      ts.isJsxAttribute(p) ? [p.name.getText()] : ts.isJsxSpreadAttribute(p) ? ["..."] : [],
    ),
  );
}

/** Alt ağaçta yazı ya da bilinmeyen bileşen var mı; ilk simgenin adı. */
function inspect(node: ts.Node, unknown?: string[]): { textual: boolean; icon: string | null } {
  let textual = false;
  let icon: string | null = null;
  const visit = (n: ts.Node) => {
    if (textual) return;
    if (ts.isJsxText(n) && n.text.trim()) {
      textual = true;
      return;
    }
    if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) {
      const open = ts.isJsxElement(n) ? n.openingElement : n;
      const name = tagName(open);
      if (!VISUAL.has(name)) {
        // Text, özel bileşen ya da iç içe düğme: yazı çiziyor olabilir.
        if (unknown && name !== "Text") {
          unknown.push(name);
          return;
        }
        textual = true;
        return;
      }
      if (!icon && /icons$/i.test(name)) {
        const nameAttr = open.attributes.properties.find(
          (p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText() === "name",
        );
        icon = nameAttr?.initializer?.getText().replace(/^["{]|["}]$/g, "") ?? name;
      }
      if (ts.isJsxElement(n)) n.children.forEach(visit);
      return;
    }
    // {koşul ? <A/> : <B/>}, {liste.map(...)} gibi ifadeler: içindeki JSX'e bak; düz metin ifadesi yazıdır.
    if (ts.isJsxExpression(n)) {
      const e = n.expression;
      if (!e) return;
      if (ts.isStringLiteral(e) || ts.isTemplateExpression(e) || ts.isNoSubstitutionTemplateLiteral(e)) {
        textual = true;
        return;
      }
      let hasJsx = false;
      const find = (x: ts.Node) => {
        if (ts.isJsxElement(x) || ts.isJsxSelfClosingElement(x) || ts.isJsxFragment(x)) {
          hasJsx = true;
          visit(x);
          return;
        }
        ts.forEachChild(x, find);
      };
      find(e);
      // JSX olmayan ifade ({label}, {t("...")}) doğrudan düğme içinde: ne olduğu bilinmez, yazı sayılır.
      if (!hasJsx && e.kind !== ts.SyntaxKind.NullKeyword) textual = true;
      return;
    }
    if (ts.isJsxFragment(n)) n.children.forEach(visit);
  };
  node.forEachChild((c) => {
    if (
      ts.isJsxText(c) ||
      ts.isJsxElement(c) ||
      ts.isJsxSelfClosingElement(c) ||
      ts.isJsxExpression(c) ||
      ts.isJsxFragment(c)
    )
      visit(c);
  });
  return { textual, icon };
}

export function scanSource(file: string, source: string, unknown?: string[]): Unlabeled[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: Unlabeled[] = [];
  const walk = (n: ts.Node) => {
    if (ts.isJsxElement(n) && PRESSABLES.has(tagName(n.openingElement))) {
      const a = attrs(n.openingElement);
      // Etiketi var, ya da bilinçli olarak erişilebilirlikten çıkarılmış / dışarıdan özellik alıyor.
      if (!a.has("accessibilityLabel") && !a.has("aria-label") && !a.has("accessible") && !a.has("...")) {
        const { textual, icon } = inspect(n, unknown);
        if (!textual) {
          const { line } = sf.getLineAndCharacterOfPosition(n.getStart());
          out.push({ file, line: line + 1, icon });
        }
      }
    }
    ts.forEachChild(n, walk);
  };
  walk(sf);
  return out;
}

export function scanDir(root: string, unknown?: string[]): Unlabeled[] {
  const out: Unlabeled[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name !== "__tests__" && e.name !== "test-utils") walk(p);
      } else if (e.name.endsWith(".tsx")) {
        out.push(...scanSource(path.relative(root, p), fs.readFileSync(p, "utf8"), unknown));
      }
    }
  };
  walk(root);
  return out;
}

/**
 * İçinde başka düğme olan Pressable'lar. Pressable varsayılan olarak tek erişilebilir öğedir: iOS'ta içindeki
 * düğmeleri VoiceOver'dan gizler (pencere arka planları gibi). Bunlarda `accessible={false}` olmalı.
 */
export function scanNestedSource(file: string, source: string): Unlabeled[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: Unlabeled[] = [];
  const hasInnerButton = (n: ts.Node): boolean => {
    let found = false;
    const visit = (x: ts.Node) => {
      if (found) return;
      if ((ts.isJsxElement(x) || ts.isJsxSelfClosingElement(x)) && x !== n) {
        const open = ts.isJsxElement(x) ? x.openingElement : x;
        if (PRESSABLES.has(tagName(open))) {
          found = true;
          return;
        }
      }
      ts.forEachChild(x, visit);
    };
    if (ts.isJsxElement(n)) n.children.forEach(visit);
    return found;
  };
  const walk = (n: ts.Node) => {
    if (ts.isJsxElement(n) && PRESSABLES.has(tagName(n.openingElement))) {
      const a = attrs(n.openingElement);
      if (!a.has("accessible") && !a.has("accessibilityActions") && !a.has("...") && hasInnerButton(n)) {
        const { line } = sf.getLineAndCharacterOfPosition(n.getStart());
        out.push({ file, line: line + 1, icon: null });
      }
    }
    ts.forEachChild(n, walk);
  };
  walk(sf);
  return out;
}

export function scanNestedDir(root: string): Unlabeled[] {
  const out: Unlabeled[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name !== "__tests__" && e.name !== "test-utils") walk(p);
      } else if (e.name.endsWith(".tsx")) {
        out.push(...scanNestedSource(path.relative(root, p), fs.readFileSync(p, "utf8")));
      }
    }
  };
  walk(root);
  return out;
}
