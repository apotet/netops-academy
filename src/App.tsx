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
import { ACADEMY_NODES, CAREER_ROLES } from './topology';

const THEME_STORAGE_KEY = 'netops-academy-theme-v2';
const NAVIGATION: AcademyNavigationSpec = {
  firstLesson: DEMO_LESSONS[0].id,
  defaultNode: 'ip-addressing',
  lessonIds: new Set(DEMO_ENGINE.lessons.keys()),
  nodeIds: new Set(ACADEMY_NODES.map(item => item.id)),
  roleIds: new Set(CAREER_ROLES.map(item => item.id)),
};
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

function readRoute(): AcademyRoute {
  return readAcademyRoute(window.location.hash, window.location.search, NAVIGATION);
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
  const { surface, nodeId: selectedNodeId, roleId: selectedRoleId, lessonId: activeLessonId } = route;
  const [session, setSession] = useState<DemoSessionEvidence>(readInitialSession);
  const [mapFullscreen, setMapFullscreen] = useState<boolean>(false);
  const mastery = useMemo(() => evaluateDemoMastery(session), [session]);
  const sourceLabel = returnLabel(route.origins[0], surface);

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
      // Keep normal in-page skip-link navigation separate from Academy routes.
      if (window.location.hash === '#academy-main') return;
      const next = readRoute();
      currentRoute.current = next;
      setRoute(next);
      if (next.surface !== 'map') setMapFullscreen(false);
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

  const commitRoute = (next: AcademyRoute, replace = false, scroll = false) => {
    currentRoute.current = next;
    setRoute(next);
    if (next.surface !== 'map') setMapFullscreen(false);
    const loc = window.location;
    const destination = writeAcademyRoute(new URL(loc.href), next, NAVIGATION);
    if (destination !== loc.pathname + loc.search + loc.hash) {
      if (replace) window.history.replaceState(null, '', destination);
      else window.history.pushState(null, '', destination);
    }
    if (scroll) window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const navigate = (next: AcademySurface, rememberOrigin = false, lessonId?: string) => {
    commitRoute(navigateAcademy(currentRoute.current, next, NAVIGATION, { rememberOrigin, lessonId }), false, true);
  };

  const selectNode = (nodeId: string) => {
    if (NAVIGATION.nodeIds.has(nodeId)) commitRoute({ ...currentRoute.current, nodeId }, true);
  };
  const selectRole = (roleId: string | null) => {
    if (!roleId || NAVIGATION.roleIds.has(roleId)) commitRoute({ ...currentRoute.current, roleId }, true);
  };
  const selectLesson = (lessonId: string) => {
    if (NAVIGATION.lessonIds.has(lessonId)) commitRoute({ ...currentRoute.current, lessonId });
  };

  const handleOpenMap = (roleId?: string) => {
    const current = currentRoute.current;
    const from = roleId && NAVIGATION.roleIds.has(roleId) ? { ...current, roleId } : current;
    commitRoute(navigateAcademy(from, 'map', NAVIGATION), false, true);
  };

  const handleOpenTextbook = (lessonId?: string) => navigate('textbook', true, lessonId);
  const handleOpenPractice = () => navigate('practice', true);
  const handleOpenProgress = () => navigate('progress', true);
  const handleReturn = () => commitRoute(returnAcademy(currentRoute.current, NAVIGATION), false, true);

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
        {surface === 'overview' && (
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

        {surface === 'map' && (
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

        {surface === 'textbook' && (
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

        {surface === 'practice' && (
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

        {surface === 'progress' && (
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
              commitRoute(navigateAcademy({ ...currentRoute.current, nodeId: directionId }, 'map', NAVIGATION), false, true);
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
