import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CLEAN_DEMO_SESSION,
  DEMO_ENGINE,
  DEMO_LESSONS,
  PRESET_DEMO_SESSION,
  createDemoSessionStore,
  demoOptionId,
  evaluateDemoMastery,
  fromDemoEngineSession,
  toDemoEngineSession,
  type DemoSessionEvidence,
} from './demo/ipDemoModule';
import { MapWorkspace } from './components/MapWorkspace';
import { OverviewSection } from './components/OverviewSection';
import { PracticeSection } from './components/PracticeSection';
import { ProgressSection } from './components/ProgressSection';
import { TextbookSection } from './components/TextbookSection';
import { TopBar } from './components/TopBar';
import {
  navigateAcademy, readAcademyRoute, returnAcademy, writeAcademyRoute,
  type AcademyFrame, type AcademyNavigationSpec, type AcademyRoute, type AcademySurface,
} from './engine/navigation';
import type { ModuleAction } from './engine/module';
import { createStudioResourceBridge, withoutStudioResourceLink } from './engine/studio-resources';
import { ACADEMY_NODES, CAREER_ROLES } from './topology';

const THEME_STORAGE_KEY = 'netops-academy-theme-v2';
const NAVIGATION: AcademyNavigationSpec = {
  firstLesson: DEMO_LESSONS[0].id,
  defaultNode: 'ip-addressing',
  lessonIds: new Set(DEMO_ENGINE.lessons.keys()),
  nodeIds: new Set(ACADEMY_NODES.map(item => item.id)),
  roleIds: new Set(CAREER_ROLES.map(item => item.id)),
};
const STUDIO_RESOURCES = createStudioResourceBridge(import.meta.env.BASE_URL);
const demoStore = createDemoSessionStore({
  getItem: key => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
});

function readInitialTheme(): boolean {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
  } catch {
    // Ignore storage restriction
  }
  return false;
}

function readInitialSession(): DemoSessionEvidence {
  const loaded = demoStore.load();
  return loaded.available ? fromDemoEngineSession(loaded.session) : CLEAN_DEMO_SESSION;
}

function readRoute(location: Pick<URL, 'pathname' | 'search' | 'hash'> = window.location) {
  const resource = STUDIO_RESOURCES.read(location);
  if (resource.status === 'absent') {
    return { resource, frame: readAcademyRoute(location.hash, location.search, NAVIGATION) };
  }
  // Renderer frames are a legacy view model, not a source of exact URLs or return targets.
  const frame = readAcademyRoute('#overview', '', NAVIGATION);
  if (resource.status === 'resolved') {
    const { target, returnTo } = resource.route;
    if (target.kind === 'lesson') return {
      resource, frame: { ...frame, surface: 'textbook', lessonId: target.activity.id } satisfies AcademyRoute,
    };
    if (target.kind === 'practice') return {
      resource, frame: {
        ...frame, surface: 'practice', lessonId: returnTo?.kind === 'lesson' ? returnTo.activity.id : frame.lessonId,
      } satisfies AcademyRoute,
    };
  }
  return { resource: { status: 'invalid' } as const, frame };
}

function returnLabel(origin: AcademyFrame | undefined, destination: AcademySurface): string | null {
  if (!origin) return null;
  switch (origin.surface) {
    case 'map': {
      const node = ACADEMY_NODES.find(item => item.id === origin.nodeId)?.shortTitle ?? 'IP-адресация';
      const role = CAREER_ROLES.find(item => item.id === origin.roleId)?.shortTitle;
      return `Вернуться на карту (${destination === 'textbook' && role ? role : node})`;
    }
    case 'textbook': {
      const code = DEMO_LESSONS.find(item => item.id === origin.lessonId)?.sectionCode ?? '§ 5.1';
      return `Вернуться к учебнику (${code})`;
    }
    case 'practice':
      return 'Вернуться в стенд практики';
    case 'progress':
      return destination === 'practice' ? 'Вернуться в реестр прогресса' : 'Вернуться к проверке и прогрессу';
    case 'overview':
      return 'Вернуться к обзору Академии';
  }
}

export default function App() {
  const [dark, setDark] = useState<boolean>(readInitialTheme);
  const [route, setRoute] = useState(readRoute);
  const currentRoute = useRef(route);
  const { frame, resource } = route;
  const invalidResource = resource.status === 'invalid';
  const { surface, nodeId: selectedNodeId, roleId: selectedRoleId, lessonId: activeLessonId } = frame;
  const [session, setSession] = useState<DemoSessionEvidence>(readInitialSession);
  const [mapFullscreen, setMapFullscreen] = useState<boolean>(false);
  const mastery = useMemo(() => evaluateDemoMastery(session), [session]);
  const origin = resource.status === 'resolved' ? resource.route.returnTo : undefined;
  const sourceLabel = origin?.kind === 'lesson'
    ? returnLabel({ ...frame, surface: 'textbook', lessonId: origin.activity.id }, surface)
    : origin?.kind === 'practice' ? returnLabel({ ...frame, surface: 'practice' }, surface)
    : resource.status === 'resolved' ? 'К обзору Академии' : returnLabel(frame.origins[0], surface);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    try {
      localStorage.setItem(THEME_STORAGE_KEY, dark ? 'dark' : 'light');
    } catch {
      // Ignore storage restriction
    }
  }, [dark]);

  useEffect(() => {
    const onLocationChange = () => {
      const next = readRoute();
      // A legacy skip anchor isn't a route. It must never hide a malformed exact link.
      if (window.location.hash === '#academy-main' && next.resource.status === 'absent') return;
      currentRoute.current = next;
      setRoute(next);
      if (next.frame.surface !== 'map') setMapFullscreen(false);
    };
    const onProgress = (event: StorageEvent) => {
      if (event.key !== null && event.key !== demoStore.key) return;
      const loaded = demoStore.load();
      if (loaded.available) setSession(fromDemoEngineSession(loaded.session));
    };
    window.addEventListener('hashchange', onLocationChange);
    window.addEventListener('popstate', onLocationChange);
    window.addEventListener('storage', onProgress);
    return () => {
      window.removeEventListener('hashchange', onLocationChange);
      window.removeEventListener('popstate', onLocationChange);
      window.removeEventListener('storage', onProgress);
    };
  }, []);

  const syncRoute = (next: ReturnType<typeof readRoute>, destination: string, replace = false, scroll = false) => {
    currentRoute.current = next;
    setRoute(next);
    if (next.frame.surface !== 'map') setMapFullscreen(false);
    const loc = window.location;
    if (destination !== loc.pathname + loc.search + loc.hash) {
      if (replace) window.history.replaceState(null, '', destination);
      else window.history.pushState(null, '', destination);
    }
    if (scroll) window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const commitRoute = (next: AcademyRoute, replace = false, scroll = false) => {
    const loc = withoutStudioResourceLink(new URL(window.location.href));
    syncRoute({ resource: { status: 'absent' }, frame: next }, writeAcademyRoute(loc, next, NAVIGATION), replace, scroll);
  };

  const commitResource = (href: string | undefined, scroll = true) => {
    if (!href) return false;
    const next = readRoute(new URL(href, window.location.href));
    if (next.resource.status !== 'resolved') return false;
    syncRoute(next, href, false, scroll);
    return true;
  };

  const navigate = (next: AcademySurface, rememberOrigin = false, lessonId?: string) => {
    commitRoute(navigateAcademy(currentRoute.current.frame, next, NAVIGATION, { rememberOrigin, lessonId }), false, true);
  };

  const selectNode = (nodeId: string) => {
    if (NAVIGATION.nodeIds.has(nodeId)) commitRoute({ ...currentRoute.current.frame, nodeId }, true);
  };
  const selectRole = (roleId: string | null) => {
    if (!roleId || NAVIGATION.roleIds.has(roleId)) commitRoute({ ...currentRoute.current.frame, roleId }, true);
  };
  const selectLesson = (lessonId: string) => {
    const current = currentRoute.current;
    if (current.resource.status === 'resolved') {
      commitResource(STUDIO_RESOURCES.lessonHref(lessonId, current.resource.route.returnTo), false);
    } else if (NAVIGATION.lessonIds.has(lessonId)) commitRoute({ ...current.frame, lessonId });
  };

  const handleOpenMap = (roleId?: string) => {
    const current = currentRoute.current.frame;
    const from = roleId && NAVIGATION.roleIds.has(roleId) ? { ...current, roleId } : current;
    commitRoute(navigateAcademy(from, 'map', NAVIGATION), false, true);
  };

  const handleOpenTextbook = (lessonId?: string) => {
    const current = currentRoute.current;
    if (current.resource.status === 'resolved') {
      commitResource(STUDIO_RESOURCES.lessonHref(lessonId ?? current.frame.lessonId, current.resource.route.target));
    } else navigate('textbook', true, lessonId);
  };
  const handleOpenPractice = () => {
    const current = currentRoute.current;
    if (current.resource.status === 'resolved') {
      commitResource(STUDIO_RESOURCES.practiceHref(current.resource.route.target));
    } else navigate('practice', true);
  };
  const handleOpenProgress = () => navigate('progress', true);
  const handleReturn = () => {
    const current = currentRoute.current;
    if (current.resource.status === 'resolved') {
      if (!commitResource(STUDIO_RESOURCES.returnHref(current.resource.route))) navigate('overview');
    } else commitRoute(returnAcademy(current.frame, NAVIGATION), false, true);
  };

  const updateSession = (action: ModuleAction) => {
    // Persist first. No React effect writes a fallback after a read/storage error.
    const result = demoStore.dispatch(action);
    if (result.session) setSession(fromDemoEngineSession(result.session));
  };
  const handleAnswerQuestion = (id: string, optionIndex: number) => {
    const optionId = demoOptionId(id, optionIndex);
    if (optionId) updateSession({ type: 'answer', id, optionId });
  };

  return (
    <div
      className="academy-shell"
      data-theme={dark ? 'dark' : 'light'}
      data-fullscreen={mapFullscreen ? 'true' : 'false'}
    >
      <a className="skip-link" href="#academy-main" onClick={event => {
        const target = document.getElementById('academy-main');
        if (!target) return;
        event.preventDefault();
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: 'start' });
      }}>
        Перейти к основному содержанию
      </a>

      {!mapFullscreen && (
        <TopBar
          surface={surface}
          dark={dark}
          onNavigate={(next) => navigate(next)}
          onToggleTheme={() => setDark((prev) => !prev)}
        />
      )}

      <main id="academy-main" className="academy-main" tabIndex={-1}>
        {invalidResource && (
          <section aria-labelledby="studio-resource-unavailable">
            <h1 id="studio-resource-unavailable">Учебный ресурс недоступен по этому адресу</h1>
            <p>Проверьте ссылку или вернитесь к обзору Академии.</p>
            <button type="button" className="btn-primary" onClick={() => navigate('overview')}>К обзору Академии</button>
          </section>
        )}

        {!invalidResource && surface === 'overview' && (
          <OverviewSection
            activeRoleId={selectedRoleId}
            demoStage={mastery.honestStage}
            readLessonsCount={session.readLessonIds.length}
            onOpenMap={handleOpenMap}
            onOpenTextbook={() => handleOpenTextbook()}
            onOpenPractice={handleOpenPractice}
            onOpenProgress={handleOpenProgress}
          />
        )}

        {!invalidResource && surface === 'map' && (
          <MapWorkspace
            dark={dark}
            selectedNodeId={selectedNodeId}
            selectedRoleId={selectedRoleId}
            demoIpStage={mastery.honestStage}
            onSelectNode={selectNode}
            onSelectRole={selectRole}
            onOpenDemoTextbook={() => handleOpenTextbook()}
            onOpenDemoPractice={handleOpenPractice}
            onOpenProgress={handleOpenProgress}
            onFullscreenChange={setMapFullscreen}
          />
        )}

        {!invalidResource && surface === 'textbook' && (
          <TextbookSection
            activeLessonId={activeLessonId}
            readLessonIds={session.readLessonIds}
            honestStage={mastery.honestStage}
            returnLabel={sourceLabel}
            onSelectLesson={selectLesson}
            onToggleLessonRead={(id) => updateSession({ type: 'toggle-lesson', id })}
            onReturnToOrigin={handleReturn}
            onOpenPractice={handleOpenPractice}
            onOpenVerification={handleOpenProgress}
          />
        )}

        {!invalidResource && surface === 'practice' && (
          <PracticeSection
            completedObjectiveIds={session.completedObjectiveIds}
            honestStage={mastery.honestStage}
            returnLabel={sourceLabel}
            onCompleteObjective={(id) => updateSession({ type: 'complete-objective', id })}
            onResetObjectives={() => updateSession({ type: 'reset-objectives' })}
            onReturnToOrigin={handleReturn}
            onOpenTextbookSection={(lessonId) => handleOpenTextbook(lessonId)}
            onOpenVerification={handleOpenProgress}
          />
        )}

        {!invalidResource && surface === 'progress' && (
          <ProgressSection
            session={session}
            honestStage={mastery.honestStage}
            contractStatus={mastery.contractStatus}
            correctCount={mastery.correctCount}
            assessmentPassed={mastery.assessmentPassed}
            returnLabel={sourceLabel}
            onAnswerQuestion={handleAnswerQuestion}
            onSubmitAssessment={() => updateSession({ type: 'submit' })}
            onResetAssessment={() => updateSession({ type: 'reset-assessment' })}
            onApplyCleanStart={() => updateSession({ type: 'reset-all' })}
            onApplyDemoPreset={() =>
              updateSession({ type: 'apply-demo-preset', session: toDemoEngineSession(PRESET_DEMO_SESSION) })
            }
            onReturnToOrigin={handleReturn}
            onOpenTextbookSection={(lessonId) => handleOpenTextbook(lessonId)}
            onOpenPractice={handleOpenPractice}
            onSelectDirectionOnMap={(directionId) => {
              if (!NAVIGATION.nodeIds.has(directionId)) return;
              commitRoute(navigateAcademy({ ...currentRoute.current.frame, nodeId: directionId }, 'map', NAVIGATION), false, true);
            }}
          />
        )}
      </main>

      {!mapFullscreen && (
        <footer className="academy-footer">
          <div className="footer-inner">
            <span>NetOps Academy · Инженерная образовательная платформа</span>
            <span>Топология 18 направлений · 9 ролей · Выборочная модульная миграция</span>
          </div>
        </footer>
      )}
    </div>
  );
}
