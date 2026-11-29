import { useEffect, useMemo, useState } from 'react';
import {
  CLEAN_DEMO_SESSION,
  DEMO_LESSONS,
  PRESET_DEMO_SESSION,
  evaluateDemoMastery,
  type DemoSessionEvidence,
} from './demo/ipDemoModule';
import { MapWorkspace } from './components/MapWorkspace';
import { OverviewSection } from './components/OverviewSection';
import { PracticeSection } from './components/PracticeSection';
import { ProgressSection } from './components/ProgressSection';
import { TextbookSection } from './components/TextbookSection';
import { TopBar, type AcademySurface } from './components/TopBar';
import { ACADEMY_NODES, CAREER_ROLES } from './topology';

const THEME_STORAGE_KEY = 'netops-academy-theme-v2';
const SESSION_STORAGE_KEY = 'netops-academy-demo-session-v2';

interface ReturnContext {
  readonly surface: AcademySurface;
  readonly label: string;
}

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
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return CLEAN_DEMO_SESSION;
    const parsed = JSON.parse(raw) as Partial<DemoSessionEvidence>;
    if (!parsed || typeof parsed !== 'object') return CLEAN_DEMO_SESSION;
    return {
      readLessonIds: Array.isArray(parsed.readLessonIds) ? parsed.readLessonIds : [],
      completedObjectiveIds: Array.isArray(parsed.completedObjectiveIds)
        ? parsed.completedObjectiveIds
        : [],
      assessmentAnswers:
        parsed.assessmentAnswers && typeof parsed.assessmentAnswers === 'object'
          ? parsed.assessmentAnswers
          : {},
      assessmentSubmitted: Boolean(parsed.assessmentSubmitted),
      isSimulatedPreset: Boolean(parsed.isSimulatedPreset),
    };
  } catch {
    return CLEAN_DEMO_SESSION;
  }
}

function readInitialSurface(): AcademySurface {
  const hash = window.location.hash.replace('#', '');
  if (
    hash === 'overview' ||
    hash === 'map' ||
    hash === 'textbook' ||
    hash === 'practice' ||
    hash === 'progress'
  ) {
    return hash;
  }
  return 'overview';
}

export default function App() {
  const [dark, setDark] = useState<boolean>(readInitialTheme);
  const [surface, setSurface] = useState<AcademySurface>(readInitialSurface);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('ip-addressing');
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [activeLessonId, setActiveLessonId] = useState<string>(DEMO_LESSONS[0].id);
  const [session, setSession] = useState<DemoSessionEvidence>(readInitialSession);
  const [returnContext, setReturnContext] = useState<ReturnContext | null>(null);
  const [mapFullscreen, setMapFullscreen] = useState<boolean>(false);

  const mastery = useMemo(() => evaluateDemoMastery(session), [session]);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    try {
      localStorage.setItem(THEME_STORAGE_KEY, dark ? 'dark' : 'light');
    } catch {
      // Ignore storage restriction
    }
  }, [dark]);

  useEffect(() => {
    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } catch {
      // Ignore storage restriction
    }
  }, [session]);

  useEffect(() => {
    const onHashChange = () => setSurface(readInitialSurface());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = (next: AcademySurface, origin?: ReturnContext | null) => {
    setSurface(next);
    if (origin !== undefined) {
      setReturnContext(origin);
    }
    if (next !== 'map') {
      setMapFullscreen(false);
    }
    if (window.location.hash !== `#${next}`) {
      window.history.replaceState(null, '', `#${next}`);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const activeNodeTitle =
    ACADEMY_NODES.find((item) => item.id === selectedNodeId)?.shortTitle ?? 'IP-адресация';
  const activeRoleTitle =
    CAREER_ROLES.find((item) => item.id === selectedRoleId)?.shortTitle ?? null;
  const activeLessonCode =
    DEMO_LESSONS.find((item) => item.id === activeLessonId)?.sectionCode ?? '§ 5.1';

  const handleOpenMap = (roleId?: string) => {
    if (roleId) setSelectedRoleId(roleId);
    navigate('map', null);
  };

  const handleOpenTextbook = (lessonId?: string) => {
    if (lessonId) setActiveLessonId(lessonId);
    const origin: ReturnContext =
      surface === 'map'
        ? {
            surface: 'map',
            label: activeRoleTitle
              ? `Вернуться на карту (${activeRoleTitle})`
              : `Вернуться на карту (${activeNodeTitle})`,
          }
        : surface === 'practice'
          ? { surface: 'practice', label: 'Вернуться в стенд практики' }
          : surface === 'progress'
            ? { surface: 'progress', label: 'Вернуться к проверке и прогрессу' }
            : { surface: 'overview', label: 'Вернуться к обзору Академии' };
    navigate('textbook', origin);
  };

  const handleOpenPractice = () => {
    const origin: ReturnContext =
      surface === 'textbook'
        ? { surface: 'textbook', label: `Вернуться к учебнику (${activeLessonCode})` }
        : surface === 'map'
          ? { surface: 'map', label: `Вернуться на карту (${activeNodeTitle})` }
          : surface === 'progress'
            ? { surface: 'progress', label: 'Вернуться в реестр прогресса' }
            : { surface: 'overview', label: 'Вернуться к обзору Академии' };
    navigate('practice', origin);
  };

  const handleOpenProgress = () => {
    const origin: ReturnContext =
      surface === 'practice'
        ? { surface: 'practice', label: 'Вернуться в стенд практики' }
        : surface === 'textbook'
          ? { surface: 'textbook', label: `Вернуться к учебнику (${activeLessonCode})` }
          : surface === 'map'
            ? { surface: 'map', label: `Вернуться на карту (${activeNodeTitle})` }
            : { surface: 'overview', label: 'Вернуться к обзору Академии' };
    navigate('progress', origin);
  };

  const handleReturn = () => {
    const target = returnContext?.surface ?? 'map';
    navigate(target, null);
  };

  const handleToggleLessonRead = (lessonId: string) => {
    setSession((prev) => {
      const exists = prev.readLessonIds.includes(lessonId);
      return {
        ...prev,
        isSimulatedPreset: false,
        readLessonIds: exists
          ? prev.readLessonIds.filter((id) => id !== lessonId)
          : [...prev.readLessonIds, lessonId],
      };
    });
  };

  const handleCompleteObjective = (objectiveId: string) => {
    setSession((prev) =>
      prev.completedObjectiveIds.includes(objectiveId)
        ? prev
        : {
            ...prev,
            isSimulatedPreset: false,
            completedObjectiveIds: [...prev.completedObjectiveIds, objectiveId],
          },
    );
  };

  const handleResetObjectives = () => {
    setSession((prev) => ({
      ...prev,
      isSimulatedPreset: false,
      completedObjectiveIds: [],
    }));
  };

  const handleAnswerQuestion = (questionId: string, optionIndex: number) => {
    setSession((prev) => ({
      ...prev,
      isSimulatedPreset: false,
      assessmentAnswers: { ...prev.assessmentAnswers, [questionId]: optionIndex },
    }));
  };

  const handleSubmitAssessment = () => {
    setSession((prev) => ({
      ...prev,
      isSimulatedPreset: false,
      assessmentSubmitted: true,
    }));
  };

  const handleResetAssessment = () => {
    setSession((prev) => ({
      ...prev,
      isSimulatedPreset: false,
      assessmentAnswers: {},
      assessmentSubmitted: false,
    }));
  };

  return (
    <div
      className="academy-shell"
      data-theme={dark ? 'dark' : 'light'}
      data-fullscreen={mapFullscreen ? 'true' : 'false'}
    >
      <a className="skip-link" href="#academy-main">
        Перейти к основному содержанию
      </a>

      {!mapFullscreen && (
        <TopBar
          surface={surface}
          dark={dark}
          onNavigate={(next) => navigate(next, null)}
          onToggleTheme={() => setDark((prev) => !prev)}
        />
      )}

      <main id="academy-main" className="academy-main">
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
            onSelectNode={setSelectedNodeId}
            onSelectRole={setSelectedRoleId}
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
            returnLabel={returnContext?.label ?? null}
            onSelectLesson={setActiveLessonId}
            onToggleLessonRead={handleToggleLessonRead}
            onReturnToOrigin={handleReturn}
            onOpenPractice={handleOpenPractice}
            onOpenVerification={handleOpenProgress}
          />
        )}

        {surface === 'practice' && (
          <PracticeSection
            completedObjectiveIds={session.completedObjectiveIds}
            honestStage={mastery.honestStage}
            returnLabel={returnContext?.label ?? null}
            onCompleteObjective={handleCompleteObjective}
            onResetObjectives={handleResetObjectives}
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
            returnLabel={returnContext?.label ?? null}
            onAnswerQuestion={handleAnswerQuestion}
            onSubmitAssessment={handleSubmitAssessment}
            onResetAssessment={handleResetAssessment}
            onApplyCleanStart={() => setSession(CLEAN_DEMO_SESSION)}
            onApplyDemoPreset={() => setSession(PRESET_DEMO_SESSION)}
            onReturnToOrigin={handleReturn}
            onOpenTextbookSection={(lessonId) => handleOpenTextbook(lessonId)}
            onOpenPractice={handleOpenPractice}
            onSelectDirectionOnMap={(directionId) => {
              setSelectedNodeId(directionId);
              navigate('map', null);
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
