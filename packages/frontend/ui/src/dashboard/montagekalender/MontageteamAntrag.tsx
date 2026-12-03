"use client";

import { useEffect, useState } from "react";
import { useUser } from "@clerk/nextjs";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { CalendarDays, CheckCircle2, Clock, XCircle } from "lucide-react";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useApplyAsTeamMutation } from "@com.synergy/frontend-backend-dashboard/montageAdminApi";

/**
 * /dashboard/montageteam — a logged-in user applies to be registered as a
 * Montageteam. Shows the application status afterwards; approved members get
 * a link to their calendar.
 */
export const MontageteamAntrag = () => {
  const { me, isLoading, role } = useAccess();
  const { user } = useUser();
  const [apply, { isLoading: sending }] = useApplyAsTeamMutation();
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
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

  const application = me?.application ?? null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res: any = await apply({
      companyName: form.companyName,
      contactName: form.contactName,
      email: form.email,
      phone: form.phone,
      memberCount: form.memberCount ? Number(form.memberCount) : undefined,
      note: form.note || undefined,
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
              : "Der Antrag konnte nicht gesendet werden."
      );
    } else {
      setShowForm(false);
    }
  };

  return (
    <div className="mx-auto mt-16 flex max-w-xl flex-col gap-4 p-4">
      <h1 className="text-2xl font-bold">Montageteam</h1>

      {isLoading && <p className="text-sm text-gray-400">Wird geladen…</p>}

      {!isLoading && role === "monteur" && me?.montageTeam && (
        <StatusBox
          icon={<CheckCircle2 className="h-5 w-5 text-green-600" />}
          title={`Sie sind Mitglied von „${me.montageTeam.name}“`}
        >
          Im Montagekalender sehen Sie die Aufträge Ihres Teams und können Tage
          blockieren, an denen Sie nicht verfügbar sind.
          <Link
            href="/dashboard/montagekalender"
            className="mt-3 inline-flex items-center gap-1 rounded-lg bg-synergy-light-blue px-3 py-2 text-sm font-medium text-white hover:bg-synergy-light-blue/90"
          >
            <CalendarDays className="h-4 w-4" /> Zum Montagekalender
          </Link>
        </StatusBox>
      )}

      {!isLoading && role === "admin" && (
        <StatusBox
          icon={<CheckCircle2 className="h-5 w-5 text-green-600" />}
          title="Sie sind Administrator"
        >
          Anträge von Montageteams prüfen Sie unter{" "}
          <Link
            href="/dashboard/montagekalender/verwaltung"
            className="text-synergy-light-blue hover:underline"
          >
            Montagekalender → Teams &amp; Anträge
          </Link>
          .
        </StatusBox>
      )}

      {!isLoading &&
        role === "customer" &&
        application?.status === "pending" && (
          <StatusBox
            icon={<Clock className="h-5 w-5 text-amber-500" />}
            title="Ihr Antrag wird geprüft"
          >
            Antrag für „{application.companyName}“ vom{" "}
            {new Date(application.createdAt).toLocaleDateString("de-AT")}. Sie
            werden freigeschaltet, sobald ein Administrator den Antrag bestätigt
            hat.
          </StatusBox>
        )}

      {!isLoading &&
        role === "customer" &&
        application?.status === "rejected" &&
        !showForm && (
          <StatusBox
            icon={<XCircle className="h-5 w-5 text-red-500" />}
            title="Ihr Antrag wurde abgelehnt"
          >
            {application.reviewNote && (
              <span className="block italic">„{application.reviewNote}“</span>
            )}
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="mt-3 rounded-lg border border-synergy-light-grey px-3 py-2 text-sm font-medium hover:bg-synergy-light-grey"
            >
              Neuen Antrag stellen
            </button>
          </StatusBox>
        )}

      {!isLoading &&
        role === "customer" &&
        (!application ||
          application.status === "approved" ||
          (application.status === "rejected" && showForm)) && (
          <form
            onSubmit={submit}
            className="flex flex-col gap-3 rounded-xl border border-synergy-light-grey bg-white p-4"
          >
            <p className="text-sm text-gray-600">
              Sie montieren für Synergie? Registrieren Sie sich als Montageteam.
              Nach der Freigabe sehen Sie Ihre Aufträge im Montagekalender und
              können Ihre Verfügbarkeit selbst pflegen.
            </p>
            <Field
              label="Firma / Teamname *"
              value={form.companyName}
              onChange={(v) => setForm({ ...form, companyName: v })}
              required
            />
            <Field
              label="Ansprechperson *"
              value={form.contactName}
              onChange={(v) => setForm({ ...form, contactName: v })}
              required
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="E-Mail *"
                type="email"
                value={form.email}
                onChange={(v) => setForm({ ...form, email: v })}
                required
              />
              <Field
                label="Telefon *"
                type="tel"
                value={form.phone}
                onChange={(v) => setForm({ ...form, phone: v })}
                required
              />
            </div>
            <Field
              label="Anzahl Monteure"
              type="number"
              value={form.memberCount}
              onChange={(v) => setForm({ ...form, memberCount: v })}
            />
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-gray-600">Nachricht</span>
              <textarea
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                rows={3}
                maxLength={2000}
                className="rounded-lg border border-synergy-light-grey px-3 py-2 text-sm"
              />
            </label>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button
              type="submit"
              disabled={sending}
              className="rounded-lg bg-synergy-light-blue px-3 py-2 text-sm font-medium text-white hover:bg-synergy-light-blue/90 disabled:opacity-50"
            >
              {sending ? "Wird gesendet…" : "Antrag senden"}
            </button>
          </form>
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
