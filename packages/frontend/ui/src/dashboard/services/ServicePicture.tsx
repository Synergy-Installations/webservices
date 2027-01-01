import { useAddServicePictureMutation } from "@com.synergy/frontend-backend-dashboard/api/services";
import { picturePath } from "@com.synergy/frontend-backend-dashboard/services/picture";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { FileButton } from "../builder/FileButton";
import { shrinkPhoto } from "../orders/photoUpload";
import { settingsProblem } from "../settings/settingsProblem";
import { buttonClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/** „So sieht ein gutes Foto aus“: an example for one requirement. */
export const ServicePicture = ({
  picture,
  title,
  onChange,
}: {
  picture: string;
  title: string;
  onChange: (picture: string) => void;
}) => {
  const t = useT();
  const [add, { isLoading }] = useAddServicePictureMutation();
  const [problem, setProblem] = useState<string | null>(null);
  const path = picturePath(picture);
  const upload = async (file: File) => {
    setProblem(null);
    const result = await add(await shrinkPhoto(file));
    if ("error" in result) setProblem(settingsProblem(result.error).message);
    else if (result.data) onChange(result.data.data.id);
  };
  return (
    <div>
      <p className="mb-1 text-sm font-medium text-gray-900">
        {t("Beispielbild (freiwillig)")}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {path && (
          // Behind the login, so Next cannot make it smaller.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={path}
            alt={t(`Beispiel für „${title}“`)}
            className="h-24 w-32 rounded-lg border border-gray-200 object-cover"
          />
        )}
        <FileButton
          accept="image/jpeg,image/png"
          disabled={isLoading}
          onFile={(file) => void upload(file)}
        >
          {isLoading && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {t(path ? "Anderes Bild" : "Bild auswählen")}
        </FileButton>
        {path && (
          <button
            type="button"
            onClick={() => onChange("")}
            className={buttonClasses("quiet")}
          >
            {t("Bild entfernen")}
          </button>
        )}
      </div>
      {problem && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {t(problem)}
        </p>
      )}
    </div>
  );
};

export default ServicePicture;
