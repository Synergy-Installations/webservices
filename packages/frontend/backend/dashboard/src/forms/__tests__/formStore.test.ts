import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../db/utils/mongodb", () => ({ dbConnect: vi.fn() }));

import { useMemoryDb } from "../../calendar/__tests__/memoryDb";
import Questionnaire from "../../db/models/questionnaire";
import QuestionnaireDay from "../../db/models/questionnaireDay";
import QuestionnaireVersion from "../../db/models/questionnaireVersion";
import { runAsCompany } from "../../platform/companyContext";
import { OPERATOR_ID } from "../../platform/tenant";
import {
  countForms,
  countReport,
  createForm,
  deleteForm,
  findOnlineForm,
  listFormQuestions,
  loadDays,
  publishForm,
  retireForm,
  saveForm,
  takePlace,
} from "../formStore";
import { starterDefinition } from "../starters";
import { sumNumbers } from "../statistics";

const db = useMemoryDb([Questionnaire, QuestionnaireDay, QuestionnaireVersion]);
const OTHER = "0000000000000000000000c2";
const here = <T>(work: () => Promise<T>) => runAsCompany(OPERATOR_ID, work);
const definition = starterDefinition("contact");
const create = (name = "Kontakt") =>
  createForm({ name, definition, websites: [] });

beforeEach(() => db.clear());

describe("own questionnaires", () => {
  it("get an address of their own, per company", () =>
    here(async () => {
      expect((await create()).slug).toBe("kontakt");
      expect((await create()).slug).toBe("kontakt-2");
      await runAsCompany(OTHER, async () => {
        expect((await create()).slug).toBe("kontakt");
        expect(await countForms()).toBe(1);
      });
      expect(await countForms()).toBe(2);
    }));

  it("are not online before somebody publishes them", () =>
    here(async () => {
      const form = await create();
      expect(await findOnlineForm("kontakt")).toBeNull();
      await publishForm(String(form._id), 1, "a");
      expect(await findOnlineForm("kontakt")).toMatchObject({ version: 1 });
      await runAsCompany(OTHER, async () => {
        expect(await findOnlineForm("kontakt")).toBeNull();
      });
    }));

  it("leave visitors on the version they began with", () =>
    here(async () => {
      const id = String((await create())._id);
      await publishForm(id, 1, "a");
      await saveForm(id, 1, { draft: { ...definition, title: "Neu" } });
      expect((await findOnlineForm("kontakt"))?.definition.title).toBe(
        definition.title
      );
      await publishForm(id, 2, "a");
      expect((await findOnlineForm("kontakt"))?.definition.title).toBe("Neu");
      expect((await findOnlineForm("kontakt", 1))?.definition.title).toBe(
        definition.title
      );
      expect(await findOnlineForm("kontakt", 3)).toBeNull();
    }));

  it("do not overwrite what somebody else saved", () =>
    here(async () => {
      const id = String((await create())._id);
      expect(await saveForm(id, 1, { draft: definition })).toHaveProperty(
        "form"
      );
      expect(await saveForm(id, 1, { draft: definition })).toEqual({
        error: "changed",
      });
      expect(await publishForm(id, 1, "a")).toEqual({ error: "changed" });
    }));

  it("can be retired, and deleted only if they never were online", () =>
    here(async () => {
      const id = String((await create())._id);
      await publishForm(id, 1, "a");
      expect(await deleteForm(id)).toBe(false);
      await retireForm(id, true);
      expect(await findOnlineForm("kontakt")).toBeNull();
      expect(await countForms()).toBe(0);
      const other = String((await create("Zweiter"))._id);
      expect(await deleteForm(other)).toBe(true);
    }));
});

describe("questions for conditions elsewhere", () => {
  it("are what visitors are asked, else the draft; not of a retired one", () =>
    here(async () => {
      const id = String((await create())._id);
      const [draft] = await listFormQuestions();
      expect(draft).toMatchObject({ id, name: "Kontakt" });
      expect(draft.questions.length).toBeGreaterThan(0);

      await publishForm(id, 1, "a");
      await saveForm(id, 1, { draft: { ...definition, pages: [] } });
      expect((await listFormQuestions())[0].questions).toEqual(draft.questions);

      await runAsCompany(OTHER, async () => {
        expect(await listFormQuestions()).toEqual([]);
      });
      await retireForm(id, true);
      expect(await listFormQuestions()).toEqual([]);
    }));
});

describe("numbers", () => {
  it("count per day and say where people stopped", () =>
    here(async () => {
      const id = String((await create())._id);
      await countReport(id, { what: "opened", page: "" });
      await countReport(id, { what: "opened", page: "" });
      await countReport(id, { what: "started", page: "" });
      await countReport(id, { what: "shown", page: "kontakt" });
      const numbers = sumNumbers(await loadDays(id, "2000-01-01"), ["kontakt"]);
      expect(numbers).toEqual({
        opened: 2,
        started: 1,
        submitted: 0,
        share: 0,
        stopped: [{ page: "kontakt", shown: 1, stopped: 1 }],
      });
    }));

  it("let in no more than the limit of the day, and say so once", () =>
    here(async () => {
      const id = String((await create())._id);
      expect(await takePlace(id, 2)).toBe("ok");
      expect(await takePlace(id, 2)).toBe("ok");
      expect(await takePlace(id, 2)).toBe("firstFull");
      expect(await takePlace(id, 2)).toBe("full");
    }));
});
