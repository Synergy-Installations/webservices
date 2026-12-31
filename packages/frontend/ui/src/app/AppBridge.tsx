"use client";

import dynamic from "next/dynamic";
import { useInApp } from "./useInApp";

const Bridge = dynamic(() => import("./Bridge"), { ssr: false });

/**
 * What the dashboard does differently in the app „Synergie Montagen“. Once
 * in the layout of the dashboard; in a browser it is nothing, not even
 * loaded.
 */
export const AppBridge = () => (useInApp() ? <Bridge /> : null);

export default AppBridge;
