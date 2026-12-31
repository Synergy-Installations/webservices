import React, { type ReactNode } from "react";

/**
 * A whole sentence with a link or bold words in the middle, so that it can be
 * translated in one piece:
 * `inParts(t("Mehr dazu in der <1>Hilfe</1>."), (words) => <Link …>{words}</Link>)`
 */
export const inParts = (
  sentence: string,
  ...show: ((words: string) => ReactNode)[]
): ReactNode =>
  sentence.split(/(<\d>.*?<\/\d>)/).map((part, index) => {
    const found = /^<(\d)>(.*)<\/\1>$/.exec(part);
    const view = found && show[Number(found[1]) - 1];
    return (
      <React.Fragment key={index}>
        {view ? view(found[2]) : part}
      </React.Fragment>
    );
  });
