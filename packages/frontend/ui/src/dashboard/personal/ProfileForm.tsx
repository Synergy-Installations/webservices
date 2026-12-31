"use client";

import { useUser } from "@clerk/nextjs";
import { useRef, useState } from "react";
import {
  useGetPersonalProfileQuery,
  useSavePersonalProfileMutation,
} from "@com.synergy/frontend-backend-dashboard/api/personal";
import {
  NAME_LENGTH,
  type PersonalProfile,
} from "@com.synergy/frontend-backend-dashboard/portal/personal";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ActionButton, ProblemText, TextField } from "../offers/fields";
import { SaveRow } from "../settings/SaveRow";
import { SettingsLoading } from "../settings/SettingsLoading";
import { settingsProblem } from "../settings/settingsProblem";
import { linkClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

const MAX_PICTURE_BYTES = 10 * 1024 * 1024;

/** The picture belongs to the login, so it is stored there. */
const Picture = () => {
  const t = useT();
  const { user } = useUser();
  const input = useRef<HTMLInputElement>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!user) return null;

  const save = async (file: File | null) => {
    if (file && file.size > MAX_PICTURE_BYTES) {
      setProblem("Das Bild ist zu groß. Bitte höchstens 10 MB.");
      return;
    }
    setProblem(null);
    setIsSaving(true);
    try {
      await user.setProfileImage({ file });
    } catch {
      setProblem(
        "Das Bild konnte nicht gespeichert werden. Bitte versuchen Sie es noch einmal."
      );
    } finally {
      setIsSaving(false);
    }
  };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-4">
        {user.imageUrl && (
          <img
            src={user.imageUrl}
            alt={t("Ihr Bild")}
            className="h-16 w-16 rounded-full object-cover"
          />
        )}
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) save(file);
          }}
        />
        <ActionButton isBusy={isSaving} onClick={() => input.current?.click()}>
          {t(user.hasImage ? "Anderes Bild" : "Bild hochladen")}
        </ActionButton>
        {user.hasImage && (
          <ActionButton
            variant="quiet"
            disabled={isSaving}
            onClick={() => save(null)}
          >
            {t("Entfernen")}
          </ActionButton>
        )}
      </div>
      <ProblemText className="mt-2">{t(problem)}</ProblemText>
    </div>
  );
};

const Form = ({ profile }: { profile: PersonalProfile }) => {
  const t = useT();
  const [draft, setDraft] = useState(profile);
  const [save, { isLoading, isSuccess, error, reset }] =
    useSavePersonalProfileMutation();
  const problem = error ? settingsProblem(error) : null;
  const fields = problem?.fields ?? {};
  const change = (key: keyof PersonalProfile) => (value: string) =>
    setDraft({ ...draft, [key]: value });
  const { firstName, lastName, phone } = draft;
  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t("Vorname")}
          value={firstName}
          maxLength={NAME_LENGTH}
          error={fields.firstName}
          onChange={change("firstName")}
        />
        <TextField
          label={t("Nachname")}
          value={lastName}
          maxLength={NAME_LENGTH}
          error={fields.lastName}
          onChange={change("lastName")}
        />
        <TextField
          label={t("Telefon")}
          type="tel"
          value={phone}
          maxLength={30}
          error={fields.phone}
          onChange={change("phone")}
        />
      </div>
      <SaveRow
        isDirty={
          firstName !== profile.firstName ||
          lastName !== profile.lastName ||
          phone !== profile.phone
        }
        isSaving={isLoading}
        isSaved={isSuccess}
        problem={t(problem?.message ?? null)}
        onSave={() => save({ firstName, lastName, phone })}
        onDiscard={() => {
          reset();
          setDraft(profile);
        }}
      />
    </div>
  );
};

/** „Name, Telefon und Bild“ */
export const ProfileForm = () => {
  const t = useT();
  const query = useGetPersonalProfileQuery();
  if (!query.data) return <SettingsLoading query={query} />;
  return (
    <div className="flex flex-col gap-6">
      <Picture />
      <Form key={JSON.stringify(query.data.data)} profile={query.data.data} />
      <p className="text-sm text-gray-600">
        {t(
          "E-Mail-Adresse, Passwort und Anmeldung mit Google oder Microsoft ändern Sie im"
        )}{" "}
        <Link href="/dashboard/user/profile" className={linkClasses}>
          {t("Benutzerkonto")}
        </Link>
        .
      </p>
    </div>
  );
};

export default ProfileForm;
