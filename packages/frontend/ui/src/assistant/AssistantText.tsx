import Link from "next/link";
import { memo } from "react";
import { type Inline, parseMarkdown } from "./markdown";

const Parts = ({
  parts,
  linkClass,
}: {
  parts: Inline[];
  linkClass?: string;
}) => (
  <>
    {parts.map((part, index) => {
      if (part.type === "break") return <br key={index} />;
      const shown =
        part.type === "link" ? (
          <Link key={index} href={part.href} className={linkClass}>
            {part.text}
          </Link>
        ) : (
          part.text
        );
      return part.bold ? (
        <strong key={index} className="font-semibold">
          {shown}
        </strong>
      ) : (
        <span key={index}>{shown}</span>
      );
    })}
  </>
);

/**
 * Text of Claude: paragraphs, bold, lists and links to our own pages. No
 * HTML and no images, whatever it writes (markdown.ts).
 */
export const AssistantText = memo(function AssistantText({
  text,
  isStreaming = false,
  linkClass,
}: {
  text: string;
  /** More is coming: hides half marks at the end. */
  isStreaming?: boolean;
  linkClass?: string;
}) {
  return (
    <div className="flex flex-col gap-3 break-words">
      {parseMarkdown(text, isStreaming).map((block, index) => {
        if (block.type === "paragraph") {
          return (
            <p key={index}>
              <Parts parts={block.content} linkClass={linkClass} />
            </p>
          );
        }
        const items = block.items.map((item, place) => (
          <li key={place}>
            <Parts parts={item} linkClass={linkClass} />
          </li>
        ));
        return block.ordered ? (
          <ol
            key={index}
            start={block.start}
            className="flex list-decimal flex-col gap-1 pl-6"
          >
            {items}
          </ol>
        ) : (
          <ul key={index} className="flex list-disc flex-col gap-1 pl-5">
            {items}
          </ul>
        );
      })}
    </div>
  );
});

export default AssistantText;
