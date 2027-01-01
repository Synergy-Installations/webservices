import type { Box } from "./places";

const SPACE_PX = 6;

/**
 * A frame around the place. It lies above the page and lets every click
 * through: people press the real button, not ours.
 */
export const TourMark = ({
  box,
  isInWindow = false,
}: {
  box: Box;
  /** In the window of the assistant, which lies above everything. */
  isInWindow?: boolean;
}) => (
  <div
    aria-hidden="true"
    className={`pointer-events-none fixed rounded-xl border-4 border-cyan-600 shadow-[0_0_0_4px_rgba(255,255,255,0.85)] motion-safe:transition-[top,left,width,height] ${
      isInWindow ? "z-[65]" : "z-[55]"
    }`}
    style={{
      top: box.top - SPACE_PX,
      left: Math.max(2, box.left - SPACE_PX),
      width: `min(${box.width + 2 * SPACE_PX}px, calc(100vw - 4px))`,
      height: box.height + 2 * SPACE_PX,
    }}
  />
);

export default TourMark;
