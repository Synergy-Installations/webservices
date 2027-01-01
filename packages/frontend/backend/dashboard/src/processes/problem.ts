/** A sentence for the person who clicked. Pure. */
export class ProcessProblem extends Error {
  constructor(
    message: string,
    readonly status: 400 | 403 | 404 | 409 = 409
  ) {
    super(message);
    this.name = "ProcessProblem";
  }
}
