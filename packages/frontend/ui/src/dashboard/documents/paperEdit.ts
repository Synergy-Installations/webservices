/** What is typed into a paper before it is saved — pure. */
import type { PaperView } from "@com.synergy/frontend-backend-dashboard/api/papers";

export interface EditedPhoto {
  filePath: string;
  name: string;
  caption: string;
  section: string;
}

export interface PaperEdit {
  values: Record<string, string>;
  photos: EditedPhoto[];
  questions: string[];
}

export const editOf = (
  paper: Pick<PaperView, "values" | "photos" | "questions">
): PaperEdit => ({
  values: { ...paper.values },
  photos: paper.photos.map(({ file, caption, section }) => ({
    filePath: file.filePath,
    name: file.name,
    caption,
    section,
  })),
  questions: [...(paper.questions ?? [])],
});

/** Something typed that the server does not have yet. */
export function isChanged(before: PaperEdit, now: PaperEdit): boolean {
  const keys = Object.keys({ ...before.values, ...now.values });
  return (
    keys.some(
      (key) =>
        (before.values[key] ?? "").trim() !== (now.values[key] ?? "").trim()
    ) ||
    JSON.stringify(before.photos) !== JSON.stringify(now.photos) ||
    before.questions.join("\n") !== now.questions.join("\n")
  );
}
