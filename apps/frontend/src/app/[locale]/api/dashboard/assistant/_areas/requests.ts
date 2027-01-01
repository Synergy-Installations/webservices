import { z } from "zod";
import type { RequestsOfProject } from "@com.synergy/frontend-backend-dashboard/api/requests";
import {
  compact,
  dayLabel,
  linkTo,
  readable,
  shorten,
} from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/shape";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import type {
  ProposalDraft,
  ProposalLine,
} from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import {
  proposeTool,
  readTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import type { CustomerProgress } from "@com.synergy/frontend-backend-dashboard/portal/customerProgress";
import type { WaitingProject } from "@com.synergy/frontend-backend-dashboard/requests/overview";
import {
  answerWords,
  isOpen,
  parseAnswer,
  parseRequests,
  proposedDeadline,
  REQUEST_KINDS,
  REQUEST_LIMITS,
  REQUEST_STATES,
  REQUEST_TO,
  type RequestInput,
  type RequestKind,
  takesFiles,
} from "@com.synergy/frontend-backend-dashboard/requests/request";
import type {
  AskedRequest,
  OfficeRequest,
} from "@com.synergy/frontend-backend-dashboard/requests/requestView";
import type { RequestSuggestion } from "@com.synergy/frontend-backend-dashboard/requests/suggestions";
import { GET as overviewRoute } from "../../requests/route";
import { GET as progressRoute } from "../../submits/[id]/progress/route";
import { GET as requestsRoute } from "../../submits/[id]/requests/route";
import { GET as suggestionsRoute } from "../../submits/[id]/requests/suggestions/route";
import { ifAllowed, readRoute, submitOf, type ToolContext } from "../_context";
import { cardLines, checked, projectLine } from "../_tools/_cards";
import { anfrage, day, id } from "../_tools/_inputs";
import { weighty } from "./_area";

const requestsOf = (context: ToolContext, submitId: string) =>
  readRoute<RequestsOfProject>(context, requestsRoute, {
    path: `submits/${submitId}/requests`,
    params: { id: submitId },
  });

const suggestionsOf = async (context: ToolContext, submitId: string) =>
  (
    await readRoute<{ suggestions: RequestSuggestion[] }>(
      context,
      suggestionsRoute,
      {
        path: `submits/${submitId}/requests/suggestions`,
        params: { id: submitId },
      }
    )
  ).suggestions;

const shape = (request: AskedRequest | OfficeRequest) =>
  compact({
    anforderung: request._id,
    was: request.title,
    art: REQUEST_KINDS[request.kind],
    hinweis: shorten(request.hint, 300),
    auswahl: request.options,
    einheit: request.unit,
    tage: request.days.map(dayLabel),
    stand: REQUEST_STATES[request.state],
    bis: request.dueDate && dayLabel(request.dueDate),
    ueberfaellig: request.isLate || null,
    freiwillig: !request.isRequired || null,
    warumNochmal: request.state === "again" ? request.reason : null,
    antwort: request.answer
      ? shorten(answerWords(request, request.answer.text), 600)
      : null,
    dateien: request.answer?.files.map(({ name }) => name),
    nochNichtAbgegeben: request.drafts.map(({ name }) => name),
    ...("to" in request && {
      von: request.toName || REQUEST_TO[request.to],
      angefordert: dayLabel(request.askedOn),
      erinnert: request.reminders || null,
      antwortetNicht: request.isGivenUp || null,
    }),
  });

/** „Planung (seit Mo, 12. Jänner)“ for each service. */
const progressWords = (
  { lines, now, isDone, needs }: CustomerProgress,
  submitId: string
) => ({
  geradeGeschieht: now,
  fertig: isDone || null,
  // What waits for the customer besides the requests: an offer, a message.
  wartetAufKunden: needs?.map(({ text, path }) =>
    path ? `${text} (${linkTo.submit(submitId, path)})` : text
  ),
  stufen: lines.map(({ service, stages }) =>
    compact({
      leistung: service,
      stufen: stages.map(({ name, state, day: at }) =>
        [
          name,
          { done: "erledigt", now: "läuft", next: "kommt" }[state],
          at && `(${dayLabel(at)})`,
        ]
          .filter(Boolean)
          .join(" ")
      ),
    })
  ),
});

export const readRequests = readTool({
  name: "was_noch_fehlt",
  description:
    "Was für ein Projekt noch gebraucht wird und was schon da ist: angeforderte Fotos, Dokumente, Antworten, mit Frist. Beim Kunden auch, wie weit das Projekt ist und was sonst auf ihn wartet (wartetAufKunden), zum Beispiel ein Angebot: Nenn das immer mit, es gehört zu dem, was er noch tun muss. Für das Büro zusätzlich Vorschläge aus den Leistungen, die noch niemand angefordert hat.",
  input: z.object({ anfrage }),
  status: "Sieht nach, was noch fehlt …",
  async run({ anfrage: named }, context: ToolContext) {
    const submitId = submitOf(context, named);
    const [data, progress] = await Promise.all([
      requestsOf(context, submitId),
      context.role === "customer"
        ? ifAllowed(
            readRoute<CustomerProgress>(context, progressRoute, {
              path: `submits/${submitId}/progress`,
              params: { id: submitId },
            })
          )
        : null,
    ]);
    const suggestions =
      data.isOffice && data.mayManage
        ? await ifAllowed(suggestionsOf(context, submitId))
        : null;
    return {
      data: readable({
        link: linkTo.submit(submitId),
        ...(progress && { projekt: progressWords(progress, submitId) }),
        da: data.isOffice
          ? `${data.count.there} von ${data.count.all}`
          : undefined,
        angefordert: data.requests.length
          ? data.requests.map(shape)
          : "Nichts.",
        vorschlaege: suggestions?.map(({ key, request, known }) => ({
          vorschlag: key,
          was: request.title,
          art: REQUEST_KINDS[request.kind],
          von: REQUEST_TO[request.to],
          schonImFragebogen: known,
        })),
      }),
    };
  },
});

export const readWaiting = readTool({
  name: "warten_auf_kunden",
  description:
    "Alle Projekte, bei denen etwas Angefordertes fehlt oder angekommen und noch nicht angesehen ist, mit Alter. Am längsten Wartendes zuerst.",
  input: z.object({}),
  status: "Sieht nach, worauf gewartet wird …",
  async run(_input, context: ToolContext) {
    const { projects } = await readRoute<{ projects: WaitingProject[] }>(
      context,
      overviewRoute,
      { path: "requests" }
    );
    return {
      data: projects.length
        ? readable({
            link: "/dashboard/warten",
            projekte: projects.slice(0, 30).map((project) => ({
              anfrage: project.submitId,
              name: project.name,
              da: `${project.count.there} von ${project.count.all}`,
              fehlt: project.missing.map(({ title }) => title),
              seitTagen: project.days,
              ueberfaellig: project.isLate || null,
              zumAnsehen: project.toCheck || null,
              antwortetNicht: project.isGivenUp || null,
              heuteErinnerbar: project.mayRemind,
            })),
            weitere: Math.max(projects.length - 30, 0) || null,
          })
        : "Auf niemanden wird gewartet.",
    };
  },
});

const anforderung = id("Kennung der Anforderung aus was_noch_fehlt");

export const answerRequest = proposeTool({
  name: "anforderung_beantworten",
  description:
    "Karte: eine Antwort abgeben, die vom Kunden oder vom Team verlangt wurde (Text, Zahl, Auswahl oder Tag). Nimm nur, was die Person selbst gesagt hat. Fotos und Dokumente gibst du mit dateien_einsortieren ab, Ort „anforderung:…“.",
  input: z.object({
    anfrage,
    anforderung,
    antwort: z
      .string()
      .max(REQUEST_LIMITS.text)
      .describe("Bei einem Tag JJJJ-MM-TT, bei einer Auswahl der Wortlaut"),
  }),
  status: "Bereitet die Antwort vor …",
  async run(
    { anfrage: named, anforderung: wanted, antwort },
    context: ToolContext
  ) {
    const submitId = submitOf(context, named);
    const { requests } = await requestsOf(context, submitId);
    const request = (requests as AskedRequest[]).find(
      ({ _id }) => _id === wanted
    );
    if (!request?.mayAnswer) {
      throw new ToolError("Diese Antwort wird von der Person nicht gebraucht.");
    }
    const { kind, options, days } = request;
    if (takesFiles(kind)) {
      throw new ToolError(
        `Dafür braucht es ${kind === "photo" ? "ein Foto" : "eine Datei"}. Bitte die Person, es hier anzuhängen.`
      );
    }
    const { text } = checked(
      parseAnswer(request, { text: antwort }, [], todayInVienna())
    );
    const edit: ProposalLine["edit"] =
      kind === "choice" || kind === "date"
        ? {
            field: "text",
            type: "choice",
            options: (kind === "date" ? days : options).map((value) => ({
              value,
              label: kind === "date" ? formatDay(value) : value,
            })),
          }
        : {
            field: "text",
            type: kind === "text" ? "longText" : "text",
            maxLength: REQUEST_LIMITS.text,
          };
    return {
      title: say("Antwort abgeben"),
      lines: cardLines(
        await projectLine(context, submitId),
        { label: say("Gefragt"), value: request.title },
        {
          label: request.unit
            ? say(`Ihre Antwort in ${request.unit}`)
            : say("Ihre Antwort"),
          value: text,
          edit,
        },
        request.reserves && {
          label: say("Hinweis"),
          value: say("Der Tag wird gleich für Sie vorgemerkt."),
        }
      ),
      action: proposalAction(
        "requestAnswer",
        { submitId, requestId: request._id },
        { text }
      ),
    };
  },
});

const KINDS: Record<string, RequestKind> = {
  foto: "photo",
  dokument: "document",
  text: "text",
  zahl: "number",
  auswahl: "choice",
  tag: "date",
};

export const askFor = proposeTool({
  name: "etwas_anfordern",
  description:
    "Karte: Fotos, Dokumente, Antworten oder einen Tag vom Kunden oder vom Montageteam anfordern, mehrere auf einmal. Lies zuerst was_noch_fehlt: Was dort schon angefordert oder im Fragebogen steht, wird nicht noch einmal gefragt. Schreib Titel und Hinweis so, wie der Kunde sie liest.",
  input: z.object({
    anfrage,
    vorschlaege: z
      .array(z.string().max(120))
      .max(REQUEST_LIMITS.atOnce)
      .describe("`vorschlag` aus was_noch_fehlt")
      .optional(),
    sachen: z
      .array(
        z.object({
          art: z.enum(
            Object.keys(KINDS) as [keyof typeof KINDS & string, ...string[]]
          ),
          titel: z
            .string()
            .max(REQUEST_LIMITS.title)
            .describe("zum Beispiel „Foto vom Zählerkasten“"),
          hinweis: z.string().max(REQUEST_LIMITS.hint).optional(),
          von: z.enum(["kunde", "montageteam"]).optional(),
          freiwillig: z.boolean().optional(),
          auswahl: z
            .array(z.string().max(REQUEST_LIMITS.option))
            .max(REQUEST_LIMITS.options)
            .optional(),
          einheit: z.string().max(REQUEST_LIMITS.unit).optional(),
          tage: z.array(day("Vorschlag")).max(REQUEST_LIMITS.days).optional(),
        })
      )
      .max(REQUEST_LIMITS.atOnce)
      .optional(),
    bis: day("Frist. Ohne Angabe: die übliche der Firma").optional(),
  }),
  status: "Stellt zusammen, was fehlt …",
  async run(
    { anfrage: named, vorschlaege = [], sachen = [], bis },
    context: ToolContext
  ) {
    const submitId = submitOf(context, named);
    const data = await requestsOf(context, submitId);
    if (!data.isOffice || !data.mayManage) {
      throw new ToolError("Etwas anfordern kann nur das Büro.");
    }
    const today = todayInVienna();
    const dueDate = bis ?? proposedDeadline(today, data.daysToAnswer);
    const suggestions = vorschlaege.length
      ? await suggestionsOf(context, submitId)
      : [];
    const picked = vorschlaege.map((key): Partial<RequestInput> => {
      const found = suggestions.find((entry) => entry.key === key);
      if (!found) {
        throw new ToolError(
          "Einen dieser Vorschläge gibt es nicht mehr. Lies was_noch_fehlt noch einmal."
        );
      }
      return { ...found.request, dueDate };
    });
    const requests = checked(
      parseRequests(
        [
          ...picked,
          ...sachen.map(
            (entry): Partial<RequestInput> => ({
              kind: KINDS[entry.art],
              title: entry.titel,
              hint: entry.hinweis ?? "",
              to: entry.von === "montageteam" ? "crew" : "customer",
              isRequired: !entry.freiwillig,
              options: entry.auswahl ?? [],
              unit: entry.einheit ?? "",
              days: entry.tage ?? [],
              dueDate,
            })
          ),
        ],
        today
      )
    );
    const isForCustomer = requests.some(({ to }) => to === "customer");
    const isForCrew = requests.some(({ to }) => to === "crew");
    return weighty({
      title: say("Etwas anfordern"),
      verb: say("Anfordern"),
      lines: cardLines(
        await projectLine(context, submitId),
        requests.flatMap(({ kind, title, hint, to, options, days }, index) => [
          {
            label: `${say(REQUEST_KINDS[kind])}${to === "crew" ? ` (${say("Montageteam")})` : ""}`,
            value: title,
            edit: {
              field: `requests.${index}.title`,
              type: "text" as const,
              maxLength: REQUEST_LIMITS.title,
            },
          },
          ...(hint
            ? [
                {
                  label: say("Hinweis dazu"),
                  value: hint,
                  edit: {
                    field: `requests.${index}.hint`,
                    type: "longText" as const,
                    maxLength: REQUEST_LIMITS.hint,
                  },
                },
              ]
            : []),
          ...(options.length || days.length
            ? [
                {
                  label: say("Zur Auswahl"),
                  value: [...options, ...days.map((at) => formatDay(at))].join(
                    "\n"
                  ),
                },
              ]
            : []),
        ]),
        !!dueDate && { label: say("Bis wann"), value: formatDay(dueDate) }
      ),
      meaning: {
        what: say(
          "Es steht gleich im Projekt zum Abgeben bereit, und eine E-Mail sagt Bescheid."
        ),
        who: say(
          isForCustomer && isForCrew
            ? "Betroffen sind der Kunde und das Montageteam."
            : isForCustomer
              ? "Betroffen ist der Kunde."
              : "Betroffen ist das Montageteam."
        ),
        undo: say(
          "Sie können es jederzeit zurückziehen. Die E-Mail ist dann schon verschickt."
        ),
      },
      action: proposalAction("requestsAsk", { submitId }, { requests }),
    });
  },
});

export const changeRequest = proposeTool({
  name: "anforderung_bearbeiten",
  description:
    "Karte: etwas Angefordertes annehmen, noch einmal verlangen (mit Grund, den der Kunde liest), daran erinnern, die Frist ändern oder es zurückziehen.",
  input: z.object({
    anfrage,
    anforderung,
    aktion: z.enum([
      "annehmen",
      "nochmal",
      "erinnern",
      "frist",
      "zurueckziehen",
    ]),
    grund: z
      .string()
      .max(REQUEST_LIMITS.reason)
      .describe("Nur bei „nochmal“, höflich und verständlich")
      .optional(),
    bis: day("Neue Frist, bei „frist“ und „nochmal“").optional(),
  }),
  status: "Sieht die Anforderung an …",
  async run(
    { anfrage: named, anforderung: wanted, aktion, grund = "", bis },
    context: ToolContext
  ): Promise<ProposalDraft> {
    const submitId = submitOf(context, named);
    const data = await requestsOf(context, submitId);
    if (!data.isOffice || !data.mayManage) {
      throw new ToolError("Das entscheidet das Büro.");
    }
    const request = data.requests.find(({ _id }) => _id === wanted);
    if (!request) throw new ToolError("Diese Anforderung gibt es nicht mehr.");
    const open = isOpen(request.state);
    const isPossible = {
      annehmen: request.state === "answered",
      nochmal: request.state === "answered" || request.state === "accepted",
      erinnern: open,
      frist: open,
      zurueckziehen: open || request.state === "answered",
    }[aktion];
    if (!isPossible) {
      throw new ToolError(
        `Das passt nicht zum Stand „${REQUEST_STATES[request.state]}“.`
      );
    }
    if (bis && bis < todayInVienna()) {
      throw new ToolError("Die Frist ist schon vorbei.");
    }
    const ids = { submitId, requestId: request._id };
    const { revision } = request;
    const who = say(
      request.to === "customer"
        ? "Betroffen ist der Kunde."
        : request.to === "crew"
          ? "Betroffen ist das Montageteam."
          : `Betroffen: ${request.toName}.`
    );
    const lines = (...more: (ProposalLine | false)[]) =>
      cardLines({ label: say("Angefordert"), value: request.title }, ...more);
    const about = await projectLine(context, submitId);
    const withProject = (own: ProposalLine[]) => cardLines(about, own);
    const until = !!bis && { label: say("Bis wann"), value: formatDay(bis) };
    switch (aktion) {
      case "annehmen":
        return {
          title: say("Angefordertes annehmen"),
          lines: withProject(lines()),
          action: proposalAction("requestInside", ids, {
            action: "accept",
            revision,
          }),
        };
      case "frist":
        return {
          title: say("Frist ändern"),
          lines: withProject(
            lines(until || { label: say("Bis wann"), value: say("Ohne Frist") })
          ),
          action: proposalAction("requestInside", ids, {
            action: "deadline",
            dueDate: bis ?? null,
            revision,
          }),
        };
      case "nochmal":
        if (!grund.trim()) {
          throw new ToolError("Sag dazu, warum es noch einmal nötig ist.");
        }
        return weighty({
          title: say("Noch einmal anfordern"),
          verb: say("Anfordern"),
          lines: withProject(
            lines(
              {
                label: say("Grund"),
                value: grund,
                edit: {
                  field: "reason",
                  type: "longText",
                  maxLength: REQUEST_LIMITS.reason,
                },
              },
              until
            )
          ),
          meaning: {
            what: say("Eine E-Mail bittet darum, es noch einmal abzugeben."),
            who,
            undo: say(
              "Sie können es jederzeit zurückziehen. Die E-Mail ist dann schon verschickt."
            ),
          },
          action: proposalAction("requestOut", ids, {
            action: "again",
            reason: grund,
            dueDate: bis ?? null,
            revision,
          }),
        });
      case "erinnern":
        return weighty({
          title: say("Erinnern"),
          verb: say("Erinnern"),
          lines: withProject(lines()),
          meaning: {
            what: say("Eine Erinnerung geht gleich hinaus."),
            who,
            undo: say("Rückgängig geht das nicht."),
          },
          action: proposalAction("requestOut", ids, {
            action: "remind",
            revision,
          }),
        });
      default:
        return weighty({
          title: say("Anforderung zurückziehen"),
          verb: say("Zurückziehen"),
          lines: withProject(lines()),
          meaning: {
            what: say(
              "Es muss nicht mehr abgegeben werden. Was schon da ist, bleibt."
            ),
            who,
            undo: say("Sie können es jederzeit neu anfordern."),
          },
          action: proposalAction("requestOut", ids, {
            action: "withdraw",
            revision,
          }),
        });
    }
  },
});

export const remindMany = proposeTool({
  name: "kunden_erinnern",
  description:
    "Karte: bei mehreren Projekten auf einmal an alles erinnern, was noch fehlt. Nur solche aus warten_auf_kunden mit `heuteErinnerbar`.",
  input: z.object({
    anfragen: z.array(id("Kennung aus warten_auf_kunden")).min(1).max(50),
  }),
  status: "Stellt die Erinnerungen zusammen …",
  async run({ anfragen }, context: ToolContext) {
    const { projects } = await readRoute<{ projects: WaitingProject[] }>(
      context,
      overviewRoute,
      { path: "requests" }
    );
    const chosen = projects.filter(
      ({ submitId, mayRemind }) => mayRemind && anfragen.includes(submitId)
    );
    if (!chosen.length) {
      throw new ToolError(
        "Dort ist nichts offen, oder heute wurde schon erinnert."
      );
    }
    return weighty({
      title: say("An Fehlendes erinnern"),
      verb: say("Erinnern"),
      lines: cardLines(
        {
          label: say("Projekte"),
          value: chosen.map(({ name }) => name).join("\n"),
        },
        chosen.length < new Set(anfragen).size && {
          label: say("Hinweis"),
          value: say("Bei den übrigen ist heute keine Erinnerung möglich."),
        }
      ),
      meaning: {
        what: say("Je Projekt geht gleich eine Erinnerung hinaus."),
        who: say("Betroffen sind alle, von denen dort etwas fehlt."),
        undo: say("Rückgängig geht das nicht."),
      },
      action: proposalAction(
        "requestsRemind",
        {},
        { submitIds: chosen.map(({ submitId }) => submitId) }
      ),
    });
  },
});
