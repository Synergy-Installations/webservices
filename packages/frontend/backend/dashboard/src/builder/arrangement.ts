/** Menu, tabs and start page of a person in this company. Server only. */
import PersonalSetup, {
  type PersonalSetupInterface,
} from "../db/models/personalSetup";
import type { Arrangement } from "../store/slices/api/me";
import { audienceOf, type AudienceViewer } from "./audiences";
import {
  isSameList,
  emptyList,
  listFor,
  type ListSetup,
  readList,
} from "./lists";
import { loadSetup } from "./setupStore";

export async function loadOwnHome(userId: string): Promise<ListSetup | null> {
  const doc = await PersonalSetup.findOne(
    { userId },
    "home"
  ).lean<PersonalSetupInterface>();
  return doc?.home ? readList(doc.home, "home") : null;
}

/** Null or nothing in it: as the company arranged it. */
export async function saveOwnHome(
  userId: string,
  home: ListSetup | null
): Promise<ListSetup | null> {
  const next = home && !isSameList(home, emptyList()) ? home : null;
  await PersonalSetup.updateOne(
    { userId },
    { $set: { home: next, updatedAt: new Date() } },
    { upsert: true }
  );
  return next;
}

/** Undefined while „Menü und Startseite“ is switched off. */
export async function arrangementFor(
  viewer: AudienceViewer & { dbUserId: string },
  isOn: boolean
): Promise<Arrangement | undefined> {
  if (!isOn) return undefined;
  const [setup, ownHome] = await Promise.all([
    loadSetup("menu"),
    loadOwnHome(viewer.dbUserId).catch((error) => {
      console.error("PERSONAL_SETUP_NOT_READ", error);
      return null;
    }),
  ]);
  const audience = audienceOf(viewer);
  return {
    menu: listFor(setup, "menu", audience),
    tabs: listFor(setup, "tabs", audience),
    home: listFor(setup, "home", audience),
    ownHome,
  };
}
