import { describe, expect, it } from "vitest";
import {
  brokenPlaceholders,
  fillLine,
  formatText,
  placeholdersIn,
  plainText,
} from "../textFormat";

const html = (template: string, values = {}) =>
  formatText(template, values).map((entry) => entry.html);

describe("own texts", () => {
  it("know paragraphs, line breaks, bold and lists", () => {
    expect(
      html("Hallo,\n\n**Wichtig:** bitte\nlesen.\n\n- eins\n- zwei")
    ).toEqual([
      "Hallo,",
      "<strong>Wichtig:</strong> bitte<br>lesen.",
      "<ul><li>eins</li><li>zwei</li></ul>",
    ]);
    expect(plainText("**Wichtig:**\n\n- eins", {})).toBe("Wichtig:\n\n- eins");
    expect(html("2 ** 3")).toEqual(["2 ** 3"]);
  });

  it("no HTML gets through, not from the text and not from a value", () => {
    expect(
      html("<b>Hallo</b> {{kunde.name}}", {
        "kunde.name": "<script>**Eva**</script>",
      })
    ).toEqual([
      "&lt;b&gt;Hallo&lt;/b&gt; &lt;script&gt;**Eva**&lt;/script&gt;",
    ]);
    // A placeholder in a value stays text.
    expect(plainText("{{a}}", { a: "{{b}}", b: "geheim" })).toBe("{{b}}");
  });

  it("leaves no gap where nothing is known", () => {
    expect(plainText("Hallo {{name}},", {})).toBe("Hallo,");
    expect(plainText("Hallo {{name}},", { name: "Eva" })).toBe("Hallo Eva,");
    expect(plainText("Eins\n\n{{hinweis}}\n\nZwei", {})).toBe("Eins\n\nZwei");
    expect(fillLine("Angebot {{nummer}}\n von uns", {})).toBe(
      "Angebot von uns"
    );
  });

  it("finds placeholders and what looks like one", () => {
    expect(placeholdersIn("{{a.b}} {{ c }} {{a.b}}")).toEqual(["a.b", "c"]);
    expect(brokenPlaceholders("{{a}} {{kunde name}}")).toEqual([
      "{{kunde name}}",
    ]);
    expect(brokenPlaceholders("{{a}} {b}")).toEqual([]);
  });
});
