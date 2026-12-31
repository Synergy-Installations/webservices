import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { inParts } from "@com.synergy/frontend-ui/language/inParts";

const html = (sentence: string) =>
  renderToStaticMarkup(
    createElement(
      "p",
      null,
      inParts(
        sentence,
        (words) => createElement("a", null, words),
        (words) => createElement("b", null, words)
      )
    )
  );

it("puts links and bold words into a whole sentence, in any order", () => {
  expect(html("Mehr in der <1>Hilfe</1>.")).toBe(
    "<p>Mehr in der <a>Hilfe</a>.</p>"
  );
  expect(html("<2>Now</2> see the <1>help</1>")).toBe(
    "<p><b>Now</b> see the <a>help</a></p>"
  );
});

it("shows signs it does not know as they are", () => {
  expect(html("a < b und <3>c</3>")).toBe(
    "<p>a &lt; b und &lt;3&gt;c&lt;/3&gt;</p>"
  );
});
