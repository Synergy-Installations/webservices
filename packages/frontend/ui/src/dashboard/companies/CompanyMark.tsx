import {
  initialsOf,
  logoPath,
} from "@com.synergy/frontend-backend-dashboard/companies/logoAddress";

/** The logo of a company, or its initials. The name stands next to it. */
export const CompanyMark = ({
  company: { id, name, logo },
  className = "h-8 w-8",
}: {
  company: { id: string; name: string; logo?: string };
  /** Size of the mark; a wide logo may be wider. */
  className?: string;
}) => {
  const src = logoPath(id, logo);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      className={`${className} !w-auto max-w-[7rem] shrink-0 object-contain`}
    />
  ) : (
    <span
      aria-hidden="true"
      className={`${className} flex shrink-0 items-center justify-center rounded-lg bg-cyan-100 text-xs font-bold text-cyan-900`}
    >
      {initialsOf(name)}
    </span>
  );
};

export default CompanyMark;
