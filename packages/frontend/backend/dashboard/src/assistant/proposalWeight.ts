/** What the list of calls (proposalRoutes.ts) says about each of them. */
export interface ProposalRouteEntry {
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  /** Below /api/dashboard/, like the folders of the routes. */
  path: string;
  /** Nothing else may stand in the body. */
  fields: readonly string[];
  /**
   * Fields that have to have one of these values: a route with an `action`
   * has an entry for each kind of it, so that each has its own weight.
   */
  fixed?: Readonly<Record<string, readonly unknown[]>>;
  /**
   * - missing: an entry like any other, also among „Alle ausführen“;
   * - "one": releases, sends or changes a setting. It has a card of its own
   *   that says what happens, whom it concerns and whether it can be undone;
   * - "two": deletes something or changes rights. The card also asks once
   *   more.
   */
  weight?: "one" | "two";
}
