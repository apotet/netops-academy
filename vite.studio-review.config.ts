import { fileURLToPath } from 'node:url';
import { lstatSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { defineConfig, mergeConfig } from 'vite';
import regular from './vite.config.ts';

const repository = fileURLToPath(new URL('./', import.meta.url));
const output = fileURLToPath(new URL('./dist-studio-review.local/', import.meta.url));
const app = fileURLToPath(new URL('./src/App.tsx', import.meta.url));
const sourceDigest = '1db4ef1ffc737d1d653c86b06485afc5291ebbe895931f5542f7eedd939b784c';
const digest = (text: string) => createHash('sha256').update(text).digest('hex');

function wireReview(source: string) {
  if (digest(source) !== sourceDigest) throw new Error('Studio App differs from the reviewed source; review bridge disabled.');
  return source
    .replace(/^import /, "import { StudioLabReviewSlot } from './studio-review/StudioLabReview';\nimport ")
    .replace('  const handleAnswerQuestion', `  const reviewSelected = surface === 'practice' &&
    resource.status === 'resolved' && resource.route.target.kind === 'practice' &&
    new URLSearchParams(window.location.search).has('academy-lab-review');
  const makeReviewPracticeHref = () => {
    if (resource.status === 'resolved' && resource.route.target.kind === 'lesson') {
      return STUDIO_RESOURCES.practiceHref(resource.route.target);
    }
    if (surface === 'textbook' || surface === 'practice') {
      const lessonHref = STUDIO_RESOURCES.lessonHref(activeLessonId);
      const lessonRoute = lessonHref && STUDIO_RESOURCES.read(new URL(lessonHref, window.location.href));
      const originLesson = resource.status === 'resolved' && resource.route.returnTo?.kind === 'lesson'
        ? resource.route.returnTo : undefined;
      return STUDIO_RESOURCES.practiceHref(originLesson ||
        (surface === 'textbook' && lessonRoute && lessonRoute.status === 'resolved' ? lessonRoute.route.target : undefined));
    }
    return undefined;
  };

` + '  const handleAnswerQuestion')
    .replace("        {!invalidResource && surface === 'practice' && (\n          <PracticeSection", `        {!invalidResource && (surface === 'textbook' || surface === 'practice') && (
          <StudioLabReviewSlot
            surface={surface}
            search={reviewSelected ? window.location.search : ''}
            practiceHref={makeReviewPracticeHref()}
            returnHref={resource.status === 'resolved' ? STUDIO_RESOURCES.returnHref(resource.route) : undefined}
            origin={origin?.kind === 'lesson' ? { ...frame, surface: 'textbook', lessonId: origin.activity.id } : undefined}
            navigationSpec={NAVIGATION}
            navigateExact={commitResource}
          />
        )}

        {!reviewSelected && !invalidResource && surface === 'practice' && (` + '\n          <PracticeSection');
}

export default defineConfig(({ command }) => {
  if (command !== 'build' || process.env.CI || process.env.GITHUB_ACTIONS) {
    throw new Error('Studio review requires an explicit local build, not CI or production.');
  }
  return mergeConfig(regular, {
    build: { outDir: output, emptyOutDir: true, copyPublicDir: false },
    plugins: [{
      name: 'academy-isolated-studio-review',
      enforce: 'pre',
      transform(source, id) {
        if (id !== app) return;
        // The regular source and production config remain byte-for-byte untouched.
        return { code: wireReview(source), map: null };
      },
      configResolved(config) {
        if (digest(readFileSync(app, 'utf8')) !== sourceDigest) throw new Error('Review App integration needs a fresh review.');
        const outputEntry = lstatSync(resolve(output), { throwIfNoEntry: false });
        if (resolve(config.root) !== resolve(repository) ||
          resolve(config.root, config.build.outDir) !== resolve(output) ||
          (outputEntry && !outputEntry.isDirectory()) ||
          config.base !== '/netops-academy/' || config.build.watch) {
          throw new Error('Studio review must stay in the dedicated review output directory.');
        }
      },
    }],
  });
});
