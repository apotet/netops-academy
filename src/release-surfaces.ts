import * as React from 'react';
import {Fragment, jsx, jsxs} from 'react/jsx-runtime';
import {createOverviewPage, createProgressPage, createPracticeSurface, createTextbookCatalog, createMapDirectionSlot} from './textbook-catalog.js';
const runtime = {Fragment, jsx, jsxs};
export const ReleaseOverview = createOverviewPage(runtime, React);
export const ReleaseProgress = createProgressPage(runtime, React);
export const ReleasePractice = createPracticeSurface(runtime, React);
export const ReleaseTextbook = createTextbookCatalog(runtime, React);
export const ReleaseMapSlot = createMapDirectionSlot(runtime, React);
