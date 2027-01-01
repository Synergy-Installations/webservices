/** What the page of a project gets about its services. Types only. */
import type { SubmitService } from "./ofProject";

export interface ServiceChoice {
  key: string;
  name: string;
  icon: string;
}

/** A step the project does not have yet. */
export interface MissingStep {
  key: string;
  title: string;
  /** How many tasks are in it. */
  tasks: number;
  proposed: boolean;
  hint?: string;
  services: string[];
}

export interface ProjectServicesView {
  services: SubmitService[];
  /** What it counts as while nobody has chosen any. */
  assumed: string[];
  choices: ServiceChoice[];
  steps: MissingStep[];
  mayChange: boolean;
}
