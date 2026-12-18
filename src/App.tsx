import { useEffect, useState } from 'react';
import { TopBar, type AcademySurface } from './components/TopBar';
import { MapWorkspace } from './components/MapWorkspace';
import { ACADEMY_NODES, CAREER_CATEGORIES, CAREER_ROLES } from './topology';
import { ReleaseOverview, ReleaseTextbook, ReleasePractice, ReleaseProgress } from './release-surfaces';
import { readSharedThemeIsDark, persistSharedTheme } from './textbook-catalog.js';
import frontispieceUrl from './assets/editorial-frontispiece.jpg';

const surfaces: readonly AcademySurface[] = ['overview', 'map', 'textbook', 'practice', 'progress'];

function readSurface(): AcademySurface {
  const hash = window.location.hash.slice(1);
  return surfaces.find(surface => surface === hash) ?? 'overview';
}

function readInitialTheme(): boolean {
  const dark = readSharedThemeIsDark();
  const url = new URL(window.location.href);
  if (['dark', 'light'].includes(url.searchParams.get('theme') ?? '')) {
    url.searchParams.delete('theme');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }
  return dark;
}

export default function App() {
  const [dark, setDark] = useState(readInitialTheme);
  const [surface, setSurface] = useState(readSurface);
  const [selectedNodeId, setSelectedNodeId] = useState('ip-addressing');
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [mapFullscreen, setMapFullscreen] = useState(false);

  useEffect(() => { persistSharedTheme(dark); }, [dark]);
  useEffect(() => {
    const sync = () => {
      if (location.hash === '#academy-main') return;
      const next = readSurface();
      setSurface(next);
      if (next !== 'map') setMapFullscreen(false);
      if (['dark', 'light'].includes(new URL(location.href).searchParams.get('theme') ?? '')) {
        setDark(readInitialTheme());
      }
    };
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);

  const navigate = (next: AcademySurface) => {
    const url = new URL(location.href);
    if (surface === 'practice' && next !== 'practice') {
      for (const key of ['tab', 'lab', 'route', 'from', 'mode', 'theme']) url.searchParams.delete(key);
    }
    url.hash = next;
    if (url.href !== location.href) history.pushState(null, '', url);
    setSurface(next);
    if (next !== 'map') setMapFullscreen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };
  const openMap = (roleId?: string) => {
    if (roleId && CAREER_ROLES.some(role => role.id === roleId)) setSelectedRoleId(roleId);
    navigate('map');
  };
  const openDirection = (directionId: string) => {
    if (!ACADEMY_NODES.some(node => node.id === directionId)) return;
    setSelectedNodeId(directionId);
    setSelectedRoleId(null);
    navigate('map');
  };
  const openTextbook = () => navigate('textbook');
  const openPractice = () => navigate('practice');
  const openProgress = () => navigate('progress');
  const toggleTheme = () => setDark(previous => !previous);

  return (
    <div className="academy-shell" data-theme={dark ? 'dark' : 'light'} data-fullscreen={mapFullscreen ? 'true' : 'false'}>
      <a className="skip-link" href="#academy-main" onClick={event => {
        const main = document.getElementById('academy-main');
        if (!main) return;
        event.preventDefault();
        main.focus({ preventScroll: true });
        main.scrollIntoView({ block: 'start' });
      }}>Перейти к основному содержанию</a>
      {!mapFullscreen && <TopBar surface={surface} dark={dark} onNavigate={navigate} onToggleTheme={toggleTheme} />}
      <main id="academy-main" className="academy-main" tabIndex={-1}>
        {surface === 'overview' && <ReleaseOverview activeRoleId={selectedRoleId} roles={CAREER_ROLES} roleGroups={CAREER_CATEGORIES} directions={ACADEMY_NODES} frontispieceUrl={frontispieceUrl} onOpenMap={openMap} onOpenTextbook={openTextbook} onOpenPractice={openPractice} onOpenProgress={openProgress} />}
        {surface === 'map' && <MapWorkspace dark={dark} selectedNodeId={selectedNodeId} selectedRoleId={selectedRoleId} onSelectNode={setSelectedNodeId} onSelectRole={setSelectedRoleId} onOpenDemoTextbook={openTextbook} onOpenDemoPractice={openPractice} onOpenProgress={openProgress} onFullscreenChange={setMapFullscreen} />}
        {surface === 'textbook' && <ReleaseTextbook dark={dark} onOpenMap={openMap} onSelectDirectionOnMap={openDirection} />}
        {surface === 'practice' && <ReleasePractice onToggleTheme={toggleTheme} />}
        {surface === 'progress' && <ReleaseProgress onOpenPractice={openPractice} onOpenTextbook={openTextbook} onOpenMap={openMap} />}
      </main>
      {!mapFullscreen && <footer className="academy-footer"><div className="footer-inner">
        <span>NetOps Academy · Инженерная образовательная платформа</span>
        <span>21 направление · 9 ролей · 7 интерактивных тренажёров</span>
      </div></footer>}
    </div>
  );
}
