import type { AcademyFrame, AcademyNavigationSpec, AcademySurface } from '../engine/navigation.ts';

export interface StudioLabReviewProps {
  readonly surface: AcademySurface;
  readonly search: string;
  readonly practiceHref: string | undefined;
  readonly returnHref: string | undefined;
  readonly origin: AcademyFrame | undefined;
  readonly navigationSpec: AcademyNavigationSpec;
  readonly navigateExact: (href: string | undefined) => boolean;
}
