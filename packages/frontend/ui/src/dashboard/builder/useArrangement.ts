import {
  type Arrangement,
  useMe,
} from "@com.synergy/frontend-backend-dashboard/meApi";

const AS_IN_THE_PROGRAM: Arrangement = {
  menu: null,
  tabs: null,
  home: null,
  ownHome: null,
};

/** How menu, tabs and start page are arranged where this page is about. */
export const useArrangement = (): Arrangement =>
  useMe().data?.data.arrangement ?? AS_IN_THE_PROGRAM;
