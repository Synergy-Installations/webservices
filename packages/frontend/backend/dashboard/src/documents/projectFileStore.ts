/** Reads the files of an Anfrage with the rights of a user. Server only. */
import type { ContentAccessShape, SubmitContentKind } from "../auth/access";
import Asset from "../db/models/asset";
import ExtraService from "../db/models/extraService";
import SignedDocument from "../db/models/signedDocument";
import Step from "../db/models/step";
import Submit from "../db/models/submit";
import Vault from "../db/models/vault";
import WorkDocument from "../db/models/workDocument";
import { FileSources, ProjectFile, projectFiles } from "./projectFiles";

export interface FileReader {
  /** `canReadContent` for this user. */
  mayRead: (
    content: ContentAccessShape,
    kind: SubmitContentKind
  ) => Promise<boolean>;
  /** `canSeeStepTasks` for this user. */
  seesTasks: (step: ContentAccessShape) => boolean;
  /** Office or Monteur. */
  isOnTeam: boolean;
}

/** Every file, whoever may read it. Never send this list to a browser. */
const EVERYTHING: FileReader = {
  mayRead: async () => true,
  seesTasks: () => true,
  isOnTeam: true,
};

type Holder = ContentAccessShape & { _id: unknown; title: string };

/** Only call it for people who may read the Anfrage itself. */
export async function readProjectFiles(
  submitId: string,
  reader: FileReader = EVERYTHING
): Promise<ProjectFile[]> {
  const [submit, steps, services, vaults, assets, papers, signed] =
    await Promise.all([
      Submit.findById(submitId, "data").lean<{ data?: unknown }>(),
      Step.find({ submitId }, "title assets tasks.photos visibility members")
        .sort({ order: 1 })
        .lean<(FileSources["steps"][number] & Holder)[]>(),
      reader.isOnTeam
        ? ExtraService.find({ submitId }, "photos")
            .sort({ day: 1 })
            .lean<FileSources["services"]>()
        : [],
      Vault.find({ submitId }, "title visibility members")
        .sort({ order: 1 })
        .lean<Holder[]>(),
      Asset.find({ submitId }, "asset vaultId").lean<
        { asset?: unknown; vaultId?: unknown }[]
      >(),
      reader.isOnTeam
        ? WorkDocument.find({ submitId, "release.state": "released" }, "pdf")
            .sort({ kind: 1 })
            .lean<FileSources["papers"]>()
        : [],
      reader.isOnTeam
        ? SignedDocument.find({ submitId, pdf: { $ne: null } }, "pdf")
            .sort({ signedAt: 1 })
            .lean<FileSources["papers"]>()
        : [],
    ]);

  const readableSteps = await keep(steps, (step) =>
    reader.mayRead(step, "steps")
  );
  const readableVaults = await keep(vaults, (vault) =>
    reader.mayRead(vault, "assets")
  );
  return projectFiles({
    submitId,
    data: submit?.data,
    steps: readableSteps.map((step) => ({
      _id: step._id,
      title: step.title,
      assets: step.assets,
      tasks: reader.seesTasks(step) ? step.tasks : [],
    })),
    services,
    vaults: readableVaults.map((vault) => ({
      _id: vault._id,
      title: vault.title,
      files: assets
        .filter((asset) => String(asset.vaultId) === String(vault._id))
        .map((asset) => asset.asset),
    })),
    papers,
    signed,
  });
}

async function keep<T>(
  entries: readonly T[],
  mayRead: (entry: T) => Promise<boolean>
): Promise<T[]> {
  const answers = await Promise.all(entries.map(mayRead));
  return entries.filter((_entry, index) => answers[index]);
}
