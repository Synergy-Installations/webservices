/** Small marks a company gives its contacts. */
export const TagList = ({ tags }: { tags: readonly string[] }) => (
  <>
    {tags.map((tag) => (
      <span
        key={tag}
        className="inline-block max-w-full truncate rounded-full bg-gray-100 px-2.5 py-0.5 text-sm text-gray-800"
      >
        {tag}
      </span>
    ))}
  </>
);
