import type { BlockKind } from "@com.synergy/frontend-backend-dashboard/processes/blocks";
import {
  Bot,
  Flag,
  GitFork,
  Hourglass,
  type LucideIcon,
  Play,
  ThumbsUp,
  Zap,
} from "lucide-react";

/** The picture of each block, the same everywhere. */
export const BLOCK_ICONS: Record<BlockKind | "start", LucideIcon> = {
  start: Play,
  action: Zap,
  wait: Hourglass,
  branch: GitFork,
  approval: ThumbsUp,
  assistant: Bot,
  end: Flag,
};

const TONES: Record<BlockKind | "start", string> = {
  start: "bg-cyan-700 text-white",
  action: "bg-cyan-50 text-cyan-800",
  wait: "bg-amber-50 text-amber-900",
  branch: "bg-gray-100 text-gray-800",
  approval: "bg-green-50 text-green-900",
  assistant: "bg-indigo-50 text-indigo-900",
  end: "bg-gray-100 text-gray-800",
};

export const BlockIcon = ({ kind }: { kind: BlockKind | "start" }) => {
  const Icon = BLOCK_ICONS[kind];
  return (
    <span
      aria-hidden="true"
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${TONES[kind]}`}
    >
      <Icon className="h-5 w-5" />
    </span>
  );
};
