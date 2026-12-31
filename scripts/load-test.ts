/**
 * How fast is the dashboard with many projects? Only against localhost and
 * only with the database `dashboard-dev`; anything else is refused. Every
 * call ends after a minute at most.
 *
 *   pnpm db:load-test --fill 2000 --person name@example.com
 *     Puts invented projects into an invented company „Lasttest“, and makes
 *     this account (it has to exist in dashboard-dev) its admin.
 *   LOAD_TEST_TOKEN=… pnpm db:load-test
 *     Asks the running website (pnpm dev, better `next start`) for half a
 *     minute, eight requests at a time, and says how long the answers took.
 *     The token is good for one minute: sign in on localhost and type
 *     `copy(await Clerk.session.getToken())` into the console.
 *   pnpm db:load-test --clean
 *     Removes the invented company with everything in it.
 */
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { Types } from "mongoose";
import {
  connectedDatabaseName,
  dbConnect,
} from "@com.synergy/frontend-backend-dashboard/mongodb";
import {
  inventedProject,
  LOAD_COMPANY,
  loadTestRefusal,
  resultsOf,
  type RouteTimes,
} from "@com.synergy/frontend-backend-dashboard/operations/loadTest";
import { runAsCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";

const LIMIT_MS = 60_000;
const MEASURE_MS = 30_000;
const AT_ONCE = 8;
const BATCH = 250;
const MAX_PROJECTS = 5_000;

const ROUTES = [
  "dashboard/me",
  "dashboard/submits",
  "dashboard/today",
  "dashboard/search?q=muster",
  "dashboard/contacts",
  "dashboard/tasks",
  "dashboard/notices",
  "dashboard/payments",
  `dashboard/evaluation?from=${new Date().getFullYear() - 1}-01-01&to=${new Date().getFullYear()}-12-31`,
  "dashboard/messages/unread",
];

const website = process.env.LOAD_TEST_URL ?? "http://localhost:3000";
const args = process.argv.slice(2);
const valueOf = (name: string): string | undefined => {
  const place = args.indexOf(name);
  return place < 0 ? undefined : args[place + 1];
};

function refuseElsewhere(database: string | undefined): void {
  const refusal = loadTestRefusal({ database, website });
  if (refusal) throw new Error(refusal);
}

/** Never another database, whatever the settings say. */
async function connect() {
  process.env.MONGODB_DB ||= "dashboard-dev";
  refuseElsewhere(process.env.MONGODB_DB);
  const mongoose = await dbConnect();
  refuseElsewhere(connectedDatabaseName());
  return mongoose;
}

async function fill(count: number, email: string | undefined, end: number) {
  const [
    { default: Company },
    { default: CompanyMember },
    { default: User },
    { default: Submit },
    { default: Step },
    { default: Message },
    { default: Chat },
  ] = await Promise.all([
    import("@com.synergy/frontend-backend-dashboard/models/company"),
    import("@com.synergy/frontend-backend-dashboard/models/companyMember"),
    import("@com.synergy/frontend-backend-dashboard/user"),
    import("@com.synergy/frontend-backend-dashboard/submit"),
    import("@com.synergy/frontend-backend-dashboard/step"),
    import("@com.synergy/frontend-backend-dashboard/message"),
    import("@com.synergy/frontend-backend-dashboard/chat"),
  ]);
  const user = email
    ? await User.findOne({ emailAddress: email }, "_id").lean<{
        _id: Types.ObjectId;
      }>()
    : null;
  if (!user) {
    throw new Error("--person: no account with this address in dashboard-dev.");
  }
  await Company.updateOne(
    { _id: LOAD_COMPANY._id },
    {
      $setOnInsert: {
        name: LOAD_COMPANY.name,
        kind: "business",
        state: "active",
        createdBy: user._id,
      },
    },
    { upsert: true }
  );
  await CompanyMember.updateOne(
    { userId: user._id },
    { $set: { accessRights: ["all:*"], active: true } },
    { upsert: true }
  );
  const now = new Date();
  const already = await Submit.countDocuments({});
  let made = 0;
  while (made < count && Date.now() < end) {
    const projects = Array.from(
      { length: Math.min(BATCH, count - made) },
      (_, i) => {
        const { steps, messages, ...project } = inventedProject(
          already + made + i,
          now
        );
        const ids = {
          submitId: new Types.ObjectId(),
          chatId: new Types.ObjectId(),
        };
        return { ids, steps, messages, project };
      }
    );
    await Submit.insertMany(
      projects.map(({ ids, project }) => ({
        _id: ids.submitId,
        data: {},
        members: [],
        ...project,
      }))
    );
    await Promise.all([
      Step.insertMany(
        projects.flatMap(({ ids, steps }) =>
          steps.map((step) => ({ ...step, submitId: ids.submitId }))
        )
      ),
      Chat.insertMany(
        projects.map(({ ids }) => ({
          _id: ids.chatId,
          submitId: ids.submitId,
          title: "Allgemein",
        }))
      ),
      Message.insertMany(
        projects.flatMap(({ ids, messages }) =>
          Array.from({ length: messages }, (_, i) => ({
            ...ids,
            sentByUserId: user._id,
            message: `Erfundene Nachricht ${i + 1}`,
          }))
        )
      ),
    ]);
    made += projects.length;
    console.log(`  ${made} of ${count}`);
  }
  console.log(`Done: ${made} projects, ${already + made} in all.`);
  if (made < count) console.log("The minute was over. Run it again for more.");
}

async function clean() {
  const mongoose = await connect();
  const folder = join(
    __dirname,
    "../packages/frontend/backend/dashboard/src/db/models"
  );
  for (const file of readdirSync(folder)) {
    if (file.endsWith(".ts")) await import(join(folder, file));
  }
  const { Company, ...models } = mongoose.models;
  await runAsCompany(LOAD_COMPANY._id, async () => {
    for (const model of Object.values(models)) {
      // Only what belongs to a company; the log cannot be changed.
      if (!model.schema.path("tenantId")) continue;
      if (model.modelName === "AuditLog") continue;
      const { deletedCount } = await model.deleteMany({});
      if (deletedCount) console.log(`  ${model.modelName}: ${deletedCount}`);
    }
  });
  await Company.deleteOne({ _id: LOAD_COMPANY._id });
  console.log("Removed.");
}

async function measure(token: string | undefined, end: number) {
  // A look at the settings is enough here: nothing is written.
  refuseElsewhere(process.env.MONGODB_DB?.trim() || "dashboard-dev");
  if (!token) console.log("Without LOAD_TEST_TOKEN: only the public routes.");
  const routes: RouteTimes[] = [
    "health",
    ...(token ? ROUTES : ["funnel/montage/availability"]),
  ].map((route) => ({ route, times: [], failed: 0 }));
  let next = 0;
  const ask = async () => {
    while (Date.now() < end) {
      const entry = routes[next++ % routes.length];
      const start = performance.now();
      try {
        const response = await fetch(`${website}/at-AT/api/${entry.route}`, {
          headers: token
            ? {
                authorization: `Bearer ${token}`,
                "x-company": LOAD_COMPANY._id,
              }
            : {},
          signal: AbortSignal.timeout(Math.max(1, end - Date.now())),
        });
        await response.arrayBuffer();
        entry.times.push(performance.now() - start);
        if (!response.ok) entry.failed++;
      } catch {
        // Stopped at the end, or the website is not there.
        if (Date.now() < end) entry.failed++;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, ask));
  console.table(resultsOf(routes));
}

async function main() {
  const start = Date.now();
  if (args.includes("--clean")) return clean();
  const wanted = valueOf("--fill");
  if (wanted === undefined) {
    return measure(process.env.LOAD_TEST_TOKEN, start + MEASURE_MS);
  }
  const count = Number(wanted);
  if (!Number.isInteger(count) || count < 1 || count > MAX_PROJECTS) {
    throw new Error(`--fill: a number up to ${MAX_PROJECTS}.`);
  }
  await connect();
  await runAsCompany(LOAD_COMPANY._id, () =>
    fill(count, valueOf("--person"), start + LIMIT_MS - 15_000)
  );
}

const stop = setTimeout(() => {
  console.error("Stopped after a minute.");
  process.exit(1);
}, LIMIT_MS);

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error((error as Error).message);
    process.exit(1);
  })
  .finally(() => clearTimeout(stop));
