import { buttonClasses } from "../shared/page/classes";

/** A button that opens the choice of a file. */
export const FileButton = ({
  children,
  accept,
  disabled = false,
  onFile,
}: {
  children: React.ReactNode;
  accept: string;
  disabled?: boolean;
  onFile: (file: File) => void;
}) => (
  <label
    className={buttonClasses(
      "secondary",
      `cursor-pointer focus-within:ring-2 focus-within:ring-cyan-700 focus-within:ring-offset-2 ${
        disabled ? "cursor-not-allowed opacity-60" : ""
      }`
    )}
  >
    {children}
    <input
      type="file"
      accept={accept}
      disabled={disabled}
      className="sr-only"
      onChange={(event) => {
        const file = event.target.files?.[0];
        // The same file can be chosen again.
        event.target.value = "";
        if (file) onFile(file);
      }}
    />
  </label>
);

export default FileButton;
