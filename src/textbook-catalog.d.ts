import type { ComponentType } from 'react';
export function createOverviewPage(runtime: unknown, react: unknown): ComponentType<Record<string, unknown>>;
export function createProgressPage(runtime: unknown, react: unknown): ComponentType<Record<string, unknown>>;
export function createPracticeSurface(runtime: unknown, react: unknown): ComponentType<Record<string, unknown>>;
export function createTextbookCatalog(runtime: unknown, react: unknown): ComponentType<Record<string, unknown>>;
export function createMapDirectionSlot(runtime: unknown, react: unknown): ComponentType<Record<string, unknown>>;
export function getDirectionCatalogData(id: string): {paragraphs?: {status: string}[]; practiceLinks?: unknown[]} | null;
export function readSharedThemeIsDark(): boolean;
export function persistSharedTheme(dark: boolean): void;
