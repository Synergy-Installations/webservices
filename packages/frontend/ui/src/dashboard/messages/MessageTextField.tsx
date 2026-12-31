import { type TextareaHTMLAttributes, useLayoutEffect, useRef } from "react";
import { inputClasses } from "../shared/page/classes";
import { sendsOnKey } from "./messageField";

/**
 * The field for a message: starts with one line, grows with the text to about
 * six lines and scrolls from there.
 */
export const MessageTextField = ({
  onSend,
  look = inputClasses,
  className = "",
  ...props
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "rows" | "onKeyDown"> & {
  onSend: () => void;
  /** Replaces the standard look of a field. */
  look?: string;
}) => {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const field = ref.current;
    if (!field) return;
    // Smaller first, or it would never shrink again.
    field.style.height = "auto";
    const border = field.offsetHeight - field.clientHeight;
    field.style.height = `${field.scrollHeight + border}px`;
  }, [props.value]);

  return (
    <textarea
      {...props}
      ref={ref}
      rows={1}
      onKeyDown={(event) => {
        const sends = sendsOnKey({
          key: event.key,
          shiftKey: event.shiftKey,
          // 229: Safari reports the Enter that ends a word this way.
          isComposing: event.nativeEvent.isComposing || event.keyCode === 229,
          hasTouchKeyboard: window.matchMedia("(pointer: coarse)").matches,
        });
        if (!sends) return;
        event.preventDefault();
        onSend();
      }}
      className={`${look} max-h-[10.25rem] resize-none ${className}`}
    />
  );
};

export default MessageTextField;
