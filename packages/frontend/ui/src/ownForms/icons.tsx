import {
  BatteryCharging,
  Building2,
  CalendarDays,
  Camera,
  Car,
  CheckCircle2,
  CircleHelp,
  Droplets,
  Fan,
  Flame,
  Grid2x2,
  Home,
  Phone,
  Plug,
  Snowflake,
  Store,
  Sun,
  Trees,
  User,
  Warehouse,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import {
  type FormIcon as FormIconName,
  isFormIcon,
} from "@com.synergy/frontend-backend-dashboard/forms/icons";

/** A roof seen from the side; the set has none. */
const Roof = ({ className }: { className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M2 14 12 5l10 9M6 10.5V19h12v-8.5" />
  </svg>
);

const PICTURES: Record<FormIconName, LucideIcon | typeof Roof> = {
  haus: Home,
  dach: Roof,
  flachdach: Warehouse,
  fassade: Building2,
  sonne: Sun,
  blitz: Zap,
  batterie: BatteryCharging,
  auto: Car,
  stecker: Plug,
  flamme: Flame,
  waermepumpe: Fan,
  klima: Snowflake,
  tropfen: Droplets,
  boden: Grid2x2,
  baum: Trees,
  werkzeug: Wrench,
  kalender: CalendarDays,
  kamera: Camera,
  telefon: Phone,
  person: User,
  firma: Store,
  frage: CircleHelp,
  haken: CheckCircle2,
};

/** Nothing for a name we do not have. */
export const FormIcon = ({
  name,
  className = "h-8 w-8",
}: {
  name: string;
  className?: string;
}) => {
  if (!isFormIcon(name)) return null;
  const Picture = PICTURES[name];
  return <Picture aria-hidden="true" className={className} />;
};
