"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useUser } from "@clerk/nextjs";
import { useMessages } from "next-intl";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { CalendarDays, CheckCircle2, Clock, XCircle } from "lucide-react";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useApplyAsTeamMutation } from "@com.synergy/frontend-backend-dashboard/montageAdminApi";
import { extractRequirements } from "@com.synergy/frontend-backend-dashboard/montageCapabilities";
import { DefaultFunnel } from "@com.synergy/frontend-ui/DefaultFunnel";
import { usePageTitle } from "../shared/page/usePageTitle";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import {
  TRADE_GROUP_TITLE,
  TRADE_OPTIONS,
} from "@com.synergy/frontend-backend-dashboard/services/capabilities";
import { buildCapabilityFunnel } from "../../shared/montage/capabilityFunnel";
import { companyLabel } from "../companies/useCompanyName";
import {
  CapabilityChips,
  useCapabilityLabel,
} from "../../shared/montage/TeamAssignmentList";
import { useT } from "../shared/language/useT";

/**
 * /dashboard/montageteam — a logged-in user applies to be registered as a
 * Montageteam. Besides the contact details, the team picks what it
 * can do in the same funnel questions customers answer (Komponenten and
 * Dienstleistungen/Schnittstelle, 1:1);
 * that selection is matched against Submits when appointments are booked.
 * Shows the application status afterwards; approved members get a link to
 * their calendar.
 */
export const MontageteamAntrag = () => {
  const t = useT();
  usePageTitle(t("Montageteam"));
  const { me, isLoading, role } = useAccess();
  const { user } = useUser();
  const messages: any = useMessages();
  const capLabel = useCapabilityLabel();
  const [apply, { isLoading: sending }] = useApplyAsTeamMutation();
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [answers, setCapabilities] = useState<string[]>([]);
  const [trades, setTrades] = useState<string[]>([]);
  const capabilities = [...answers, ...trades];
  const { isOn } = useFeatures();
  const [form, setForm] = useState({
    companyName: "",
    contactName: "",
    email: "",
    phone: "",
    memberCount: "",
    note: "",
  });

  // Prefill contact details from the Clerk profile once it is loaded.
  useEffect(() => {
    if (!user) return;
    setForm((f) => ({
      ...f,
      contactName: f.contactName || user.fullName || "",
      email: f.email || user.primaryEmailAddress?.emailAddress || "",
      phone: f.phone || user.primaryPhoneNumber?.phoneNumber || "",
    }));
  }, [user]);

  // Only the capability question(s) of the customer funnel.
  const capabilityQuestions = useMemo(
    () =>
      buildCapabilityFunnel(
        messages?.LandingPage?.ContactUs?.Funnel?.questions,
        t
      ),
    [messages, t]
  );

  // DefaultFunnel reports its state on every change; keep only the selection.
  const onFunnelChange = useCallback((questionElements: any) => {
    const next = extractRequirements(questionElements).keys;
    setCapabilities((prev) =>
      prev.join(",") === next.join(",") ? prev : next
    );
  }, []);

  const application = me?.application ?? null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (capabilities.length === 0) {
      setError(
        "Bitte wählen Sie mindestens eine Komponente oder Dienstleistung, die Ihr Team übernimmt."
      );
      return;
    }
    const res: any = await apply({
      companyName: form.companyName,
      contactName: form.contactName,
      email: form.email,
      phone: form.phone,
      memberCount: form.memberCount ? Number(form.memberCount) : undefined,
      note: form.note || undefined,
      capabilities,
    });
    if (res?.error) {
      const code = res.error?.data?.error;
      setError(
        code === "ALREADY_PENDING"
          ? "Es gibt bereits einen offenen Antrag."
          : code === "ALREADY_MEMBER"
            ? "Sie sind bereits Mitglied eines Montageteams."
            : code === "MISSING_FIELDS"
              ? "Bitte alle Pflichtfelder korrekt ausfüllen."
              : code === "MISSING_CAPABILITIES"
                ? "Bitte wählen Sie mindestens eine Komponente oder Dienstleistung, die Ihr Team übernimmt."
                : "Der Antrag konnte nicht gesendet werden."
      );
    } else {
      setShowForm(false);
    }
  };

  const showApplicationForm =
    !isLoading &&
    role === "customer" &&
    (!application ||
      application.status === "approved" ||
      (application.status === "rejected" && showForm));

  return (
    <div
      className={`mx-auto mt-16 flex flex-col gap-4 p-4 ${
        showApplicationForm ? "max-w-3xl" : "max-w-xl"
      }`}
    >
      <h1 className="text-2xl font-bold">{t("Montageteam")}</h1>

      {isLoading && (
        <p className="text-sm text-gray-600">{t("Wird geladen…")}</p>
      )}

      {!isLoading && role === "monteur" && me?.montageTeam && (
        <StatusBox
          icon={<CheckCircle2 className="h-5 w-5 text-green-600" />}
          title={t(`Sie sind Mitglied von „${me.montageTeam.name}“`)}
        >
          {t(
            "Im Montagekalender sehen Sie die Aufträge Ihres Teams und können Tage blockieren, an denen Sie nicht verfügbar sind."
          )}
          {(me.montageTeam.capabilities ?? []).length > 0 && (
            <span className="mt-2 block">
              <span className="mb-1 block text-xs text-gray-500">
                {t("Ihr Team übernimmt:")}
              </span>
              <CapabilityChips
                labels={(me.montageTeam.capabilities ?? []).map(capLabel)}
              />
            </span>
          )}
          <Link
            href="/dashboard/montagekalender"
            className="mt-3 inline-flex items-center gap-1 rounded-lg bg-cyan-700 px-3 py-2 text-sm font-medium text-white hover:bg-cyan-800"
          >
            <CalendarDays className="h-4 w-4" /> {t("Zum Montagekalender")}
          </Link>
        </StatusBox>
      )}

      {!isLoading && role === "admin" && (
        <StatusBox
          icon={<CheckCircle2 className="h-5 w-5 text-green-600" />}
          title={t("Sie sind Administrator")}
        >
          {t("Anträge von Montageteams prüfen Sie unter")}{" "}
          <Link
            href="/dashboard/montagekalender/verwaltung"
            className="text-cyan-700 hover:underline"
          >
            {t("Montagekalender → Teams & Anträge")}
          </Link>
          .
        </StatusBox>
      )}

      {!isLoading &&
        role === "customer" &&
        application?.status === "pending" && (
          <StatusBox
            icon={<Clock className="h-5 w-5 text-amber-500" />}
            title={t("Ihr Antrag wird geprüft")}
          >
            {t(
              `Antrag für „${application.companyName}“ vom ${new Date(application.createdAt).toLocaleDateString("de-AT")}. Sie werden freigeschaltet, sobald ein Administrator den Antrag bestätigt hat.`
            )}
            {(application.capabilities ?? []).length > 0 && (
              <span className="mt-2 block">
                <span className="mb-1 block text-xs text-gray-500">
                  {t("Angegebene Fähigkeiten:")}
                </span>
                <CapabilityChips
                  labels={(application.capabilities ?? []).map(capLabel)}
                />
              </span>
            )}
          </StatusBox>
        )}

      {!isLoading &&
        role === "customer" &&
        application?.status === "rejected" &&
        !showForm && (
          <StatusBox
            icon={<XCircle className="h-5 w-5 text-red-500" />}
            title={t("Ihr Antrag wurde abgelehnt")}
          >
            {application.reviewNote && (
              <span className="block italic">„{application.reviewNote}“</span>
            )}
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="mt-3 rounded-lg border border-synergy-light-grey px-3 py-2 text-sm font-medium hover:bg-synergy-light-grey"
            >
              {t("Neuen Antrag stellen")}
            </button>
          </StatusBox>
        )}

      {showApplicationForm && (
        <div className="flex flex-col gap-3 rounded-xl border border-synergy-light-grey bg-white p-4">
          <p className="text-sm text-gray-600">
            {t(
              `Sie montieren für ${companyLabel(me?.company, "Synergie")}? Registrieren Sie sich als Montageteam. Nach der Freigabe sehen Sie Ihre Aufträge im Montagekalender und können Ihre Verfügbarkeit selbst pflegen.`
            )}
          </p>

          {Object.keys(capabilityQuestions).length > 0 && (
            <div className="-mx-4 border-y border-synergy-light-grey bg-slate-50 px-4">
              <DefaultFunnel
                questionElementsRaw={capabilityQuestions}
                config={{
                  format: {
                    useKey: false,
                    useStrings: true,
                    useSelected: false,
                    useUidAsKey: false,
                  },
                }}
                ui={{
                  progressContainerClassNames: "hidden",
                  sectionContainerClassNames: "mt-4 pb-4",
                }}
                questionPresentation="scroll"
              >
                {onFunnelChange}
              </DefaultFunnel>
            </div>
          )}
          {isOn("services") && (
            <fieldset>
              <legend className="text-sm font-medium text-gray-900">
                {t(TRADE_GROUP_TITLE)}
              </legend>
              <div className="grid gap-x-4 sm:grid-cols-2">
                {TRADE_OPTIONS.map(({ key, title }) => (
                  <label
                    key={key}
                    className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-gray-900"
                  >
                    <input
                      type="checkbox"
                      checked={trades.includes(key)}
                      onChange={({ target }) =>
                        setTrades(
                          target.checked
                            ? [...trades, key]
                            : trades.filter((other) => other !== key)
                        )
                      }
                      className="h-5 w-5 shrink-0 rounded border-gray-400 text-cyan-700 focus:ring-2 focus:ring-cyan-700"
                    />
                    {t(title)}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {capabilities.length > 0 && (
            <div className="text-sm">
              <span className="mb-1 block text-xs text-gray-500">
                {t(`Ihre Auswahl (${capabilities.length}):`)}
              </span>
              <CapabilityChips labels={capabilities.map(capLabel)} />
            </div>
          )}

          {/* Kept outside the funnel above so its buttons never submit this form. */}
          <form onSubmit={submit} className="flex flex-col gap-3">
            <Field
              label={t("Firma / Teamname *")}
              value={form.companyName}
              onChange={(v) => setForm({ ...form, companyName: v })}
              required
            />
            <Field
              label={t("Ansprechperson *")}
              value={form.contactName}
              onChange={(v) => setForm({ ...form, contactName: v })}
              required
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label={t("E-Mail *")}
                type="email"
                value={form.email}
                onChange={(v) => setForm({ ...form, email: v })}
                required
              />
              <Field
                label={t("Telefon *")}
                type="tel"
                value={form.phone}
                onChange={(v) => setForm({ ...form, phone: v })}
                required
              />
            </div>
            <Field
              label={t("Anzahl Monteure")}
              type="number"
              value={form.memberCount}
              onChange={(v) => setForm({ ...form, memberCount: v })}
            />
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-gray-600">
                {t("Nachricht")}
              </span>
              <textarea
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                rows={3}
                maxLength={2000}
                className="rounded-lg border border-synergy-light-grey px-3 py-2 text-sm"
              />
            </label>
            {error && <p className="text-sm text-red-600">{t(error)}</p>}
            <button
              type="submit"
              disabled={sending}
              className="rounded-lg bg-cyan-700 px-3 py-2 text-sm font-medium text-white hover:bg-cyan-800 disabled:opacity-50"
            >
              {t(sending ? "Wird gesendet…" : "Antrag senden")}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

function StatusBox({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-synergy-light-grey bg-white p-4">
      <div className="mb-1 flex items-center gap-2 font-semibold">
        {icon}
        {title}
      </div>
      <div className="text-sm text-gray-600">{children}</div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  required,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium text-gray-600">{label}</span>
      <input
        type={type}
        value={value}
        required={required}
        min={type === "number" ? 1 : undefined}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-lg border border-synergy-light-grey px-3 py-2 text-sm"
      />
    </label>
  );
}

export default MontageteamAntrag;
