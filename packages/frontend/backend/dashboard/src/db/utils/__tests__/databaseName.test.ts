import { describe, expect, it } from "vitest";
import { chooseDatabaseName, DEVELOPMENT_DATABASE } from "../databaseName";

describe("chooseDatabaseName", () => {
  it.each([
    ["MONGODB_DB wins in development", "other", "development", "other"],
    ["MONGODB_DB wins live", "other", "production", "other"],
    ["MONGODB_DB wins in scripts", " other ", undefined, "other"],
    ["development", undefined, "development", DEVELOPMENT_DATABASE],
    ["an empty MONGODB_DB is none", " ", "development", DEVELOPMENT_DATABASE],
    ["live and preview stay as they are", undefined, "production", undefined],
    ["scripts stay as they are", undefined, undefined, undefined],
    ["tests stay as they are", "", "test", undefined],
  ])("%s", (_name, MONGODB_DB, NODE_ENV, expected) => {
    expect(chooseDatabaseName({ MONGODB_DB, NODE_ENV })).toBe(expected);
  });
});
