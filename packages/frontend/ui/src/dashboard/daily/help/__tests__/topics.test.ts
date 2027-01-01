import { describe, expect, it } from "vitest";
import {
  FEATURE_KEYS,
  type FeatureKey,
} from "@com.synergy/frontend-backend-dashboard/platform/features";
import { dashboardMenu } from "../../../shared/layout/menu";
import { SUBMIT_TABS } from "../../../submits/tabs/submitTabs";
import type { Viewer } from "../../../shared/viewer";
import { HELP_TOPICS, helpTopics, partsOf, textOf, topicFor } from "../topics";

const CUSTOMER: Viewer = {
  isAdmin: false,
  isOperator: true,
  isMontageAdmin: false,
  canViewMontageCalendar: false,
  canSeePrices: false,
  canManageOffers: false,
  canSeeContacts: false,
  canSearchUsers: false,
  canSignUpTeam: true,
  isWithoutCompany: true,
  hasJobs: false,
};
const TEAM: Viewer = {
  ...CUSTOMER,
  canSignUpTeam: false,
  canViewMontageCalendar: true,
  isWithoutCompany: false,
};
const OPERATOR: Viewer = {
  ...TEAM,
  isAdmin: true,
  isMontageAdmin: true,
  canSeePrices: true,
  canManageOffers: true,
  canSeeContacts: true,
  canSearchUsers: true,
};
const COMPANY: Viewer = { ...OPERATOR, isOperator: false, hasJobs: true };
const on = () => true;
const off = () => false;
const keys = (viewer: Viewer, isOn: (feature: FeatureKey) => boolean = on) =>
  helpTopics(viewer, isOn).map(({ key }) => key);
const lead = (path: string, viewer: Viewer) => topicFor(path, viewer, on)?.key;
const PROJECT = "/dashboard/submits/64b000000000000000000001";

describe("the topics", () => {
  it("each has an address of its own, and something to read", () => {
    const all = HELP_TOPICS.map(({ key }) => key);
    expect(new Set(all).size).toBe(all.length);
    for (const topic of HELP_TOPICS) {
      expect(topic.key).toMatch(/^[a-z]+(-[a-z]+)*$/);
      // Those are pages of their own.
      expect(["frage", "neues"]).not.toContain(topic.key);
      expect(topic.short, topic.key).toMatch(/\.$/);
      for (const { title, steps, text } of topic.parts) {
        expect([...(steps ?? []), ...(text ?? [])], title).not.toEqual([]);
      }
    }
  });

  it("are short, polite, and without words nobody knows", () => {
    for (const topic of HELP_TOPICS) {
      for (const sentence of textOf(topic, on).filter(
        (text) => text !== topic.words
      )) {
        expect(sentence.length, sentence).toBeLessThan(260);
        expect(sentence, sentence).not.toMatch(
          /\b(du|dein|deine|deinen|dir|dich|Server|API|Datenbank)\b/
        );
      }
    }
  });
});

describe("who sees which", () => {
  it("customers read about their project, not about the office", () => {
    expect(keys(CUSTOMER)).toEqual([
      "ihr-projekt",
      "ihr-termin",
      "ihr-angebot",
      "rundgang",
      "nachrichten",
      "konto",
      "app",
      "ihr-assistent",
    ]);
  });

  it("everybody reads about the assistant as they may use it", () => {
    const about = (viewer: Viewer) =>
      keys(viewer).filter((key) => key.includes("assistent"));
    expect(about(CUSTOMER)).toEqual(["ihr-assistent"]);
    expect(about(TEAM)).toEqual(["assistent-vor-ort"]);
    expect(about(COMPANY)).toEqual(["assistent"]);
  });

  it("a Montageteam reads nothing about prices", () => {
    expect(keys(TEAM)).toContain("baustelle");
    for (const key of ["angebote", "partner", "zahlungen", "einstellungen"]) {
      expect(keys(TEAM)).not.toContain(key);
    }
  });

  it("only SYNERGIE looks after companies, only others pay", () => {
    expect(keys(OPERATOR)).toContain("betreiber");
    expect(keys(OPERATOR)).not.toContain("abo");
    expect(keys(COMPANY)).toContain("abo");
    // The apps may not say where to buy something.
    expect(keys({ ...COMPANY, isInApp: true })).not.toContain("abo");
    expect(keys(COMPANY)).not.toContain("betreiber");
    expect(keys(COMPANY)).not.toContain("website");
  });

  it("nothing about functions that are switched off", () => {
    expect(keys(OPERATOR, off)).not.toContain("angebote");
    expect(keys(OPERATOR, off)).not.toContain("auswertung");
    expect(keys(OPERATOR, off)).not.toContain("ablaeufe");
    const steps = HELP_TOPICS.find(({ key }) => key === "schritte")!;
    expect(partsOf(steps, off).map(({ title }) => title)).not.toContain(
      "Vorlagen ändern"
    );
    const named = HELP_TOPICS.flatMap(({ feature, parts }) => [
      feature,
      ...parts.map((part) => part.feature),
    ]).filter((key): key is FeatureKey => !!key);
    for (const key of named) expect(FEATURE_KEYS).toContain(key);
  });
});

describe("„?“ leads to the right topic", () => {
  it.each([
    ["/dashboard", OPERATOR, "anfragen"],
    ["/dashboard", CUSTOMER, "ihr-projekt"],
    ["/dashboard", TEAM, "baustelle"],
    [PROJECT, OPERATOR, "anfragen"],
    [`${PROJECT}/steps/64b000000000000000000002/general`, OPERATOR, "schritte"],
    [`${PROJECT}/angebot`, OPERATOR, "angebote"],
    [`${PROJECT}/angebot`, CUSTOMER, "ihr-angebot"],
    [`${PROJECT}/vor-ort`, TEAM, "baustelle"],
    ["/dashboard/montagekalender/verwaltung", OPERATOR, "teams"],
    ["/dashboard/einstellungen/firma", OPERATOR, "einstellungen"],
    ["/dashboard/einstellungen/importieren", COMPANY, "importieren"],
    ["/dashboard/einstellungen/abo", COMPANY, "abo"],
    ["/dashboard/einstellungen/ablaeufe", COMPANY, "ablaeufe"],
    ["/dashboard/betreiber/firmen/x", OPERATOR, "betreiber"],
    ["/dashboard/nirgends", OPERATOR, undefined],
  ])("%s", (path, viewer, key) => {
    expect(lead(path, viewer)).toBe(key);
  });

  it("every page of the menu and every part of a project has one", () => {
    for (const viewer of [{ ...OPERATOR, hasJobs: true }, TEAM, CUSTOMER]) {
      const { main, office } = dashboardMenu(viewer, on);
      for (const { href } of [...main, ...office]) {
        // Signing up explains itself.
        if (/montageteam|firma-anlegen/.test(href)) continue;
        expect(lead(href.split("?")[0], viewer), href).toBeTruthy();
      }
    }
    for (const viewer of [CUSTOMER, TEAM, OPERATOR]) {
      for (const { path } of SUBMIT_TABS) {
        expect(lead(`${PROJECT}${path}`, viewer), path).toBeTruthy();
      }
    }
  });
});
