import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Calendar,
  ExternalLink,
  Gamepad2,
  Maximize2,
  Play,
  Search,
  ShieldCheck,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { ErrorBoundary } from '@galera/ui';
import { filterGames, formatRobinBadge, type CatalogGame, type CatalogResponse } from './catalog';

export function App() {
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shelf, setShelf] = useState<'library' | 'preview'>('library');
  const [query, setQuery] = useState('');
  const [engineFilter, setEngineFilter] = useState<'all' | 'phaser' | 'three'>('all');
  const [activeGame, setActiveGame] = useState<CatalogGame | null>(null);
  const [drawerTarget, setDrawerTarget] = useState<{ shelf: 'library' | 'preview'; slug: string } | null>(
    null,
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const playerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch('/api/catalog', { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as CatalogResponse;
        if (alive) {
          setCatalog(data);
          setError(null);
        }
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : 'Falha ao carregar biblioteca');
      }
    };
    void load();
    const timer = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (drawerOpen) setDrawerOpen(false);
        else if (activeGame) setActiveGame(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeGame, drawerOpen]);

  const activeList = useMemo(() => {
    if (!catalog) return [];
    const base = shelf === 'library' ? catalog.library : catalog.preview;
    return filterGames(base, query, engineFilter);
  }, [catalog, shelf, query, engineFilter]);

  const dailySpotlight = useMemo(() => {
    const all = catalog?.library ?? [];
    if (!all.length) return null;
    const ts = catalog?.generatedAt ? Date.parse(catalog.generatedAt) : 0;
    const dayIndex = Math.floor((Number.isFinite(ts) ? ts : 0) / 86_400_000) % all.length;
    return all[dayIndex];
  }, [catalog]);

  const drawerGame = useMemo(() => {
    if (!drawerTarget || !catalog) return null;
    const list = drawerTarget.shelf === 'library' ? catalog.library : catalog.preview;
    return list.find((g) => g.slug === drawerTarget.slug) ?? null;
  }, [catalog, drawerTarget]);

  const openQaDrawer = (game: CatalogGame | null) => {
    setDrawerTarget(game ? { shelf: game.shelf, slug: game.slug } : null);
    setDrawerOpen(true);
  };

  const requestFullscreen = () => {
    const el = playerRef.current;
    if (el && typeof el.requestFullscreen === 'function') {
      void el.requestFullscreen().catch(() => {});
    }
  };

  return (
    <ErrorBoundary gameTitle="Galera Games">
      <div className="hub-shell">
        <header className="hub-header">
          <div className="brand-group">
            <div className="brand-mark" aria-hidden="true">
              <Gamepad2 size={24} strokeWidth={2.5} />
            </div>
            <div>
              <h1 className="brand-title">Galera Games</h1>
              <p className="brand-sub">
                Biblioteca Arcade Local · {catalog?.library.length ?? 0} jogos prontos
              </p>
            </div>
          </div>

          <div className="header-actions">
            <div className="shelf-tabs" role="tablist" aria-label="Prateleiras">
              <button
                type="button"
                role="tab"
                className="shelf-tab"
                aria-selected={shelf === 'library'}
                onClick={() => setShelf('library')}
              >
                Biblioteca
                <span className="tab-count">{catalog?.library.length ?? 0}</span>
              </button>
              <button
                type="button"
                role="tab"
                className="shelf-tab"
                aria-selected={shelf === 'preview'}
                onClick={() => setShelf('preview')}
              >
                Em QA / Beta
                <span className="tab-count">{catalog?.preview.length ?? 0}</span>
              </button>
            </div>

            <button
              type="button"
              className="qa-toggle-btn"
              onClick={() => openQaDrawer(null)}
              aria-label="Abrir painel Studio QA e Fábrica"
            >
              <Activity size={16} />
              Studio QA
            </button>
          </div>
        </header>

        <section className="toolbar" aria-label="Filtros da biblioteca">
          <div className="search-box">
            <Search size={16} className="search-icon" aria-hidden="true" />
            <input
              type="search"
              className="search-input"
              placeholder="Buscar jogo, gênero ou tema..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Buscar jogos"
            />
          </div>

          <div className="filter-pills">
            {(['all', 'phaser', 'three'] as const).map((eng) => (
              <button
                key={eng}
                type="button"
                className="filter-pill"
                aria-pressed={engineFilter === eng}
                onClick={() => setEngineFilter(eng)}
              >
                {eng === 'all' ? 'Todos' : eng === 'phaser' ? '2D · Phaser' : '3D · Three.js'}
              </button>
            ))}
          </div>
        </section>

        {dailySpotlight && shelf === 'library' && !query && engineFilter === 'all' && (
          <section className="spotlight-strip" aria-label="Destaque Diário">
            <div className="spotlight-text">
              <span className="spotlight-badge">
                <Calendar size={13} /> Desafio do Dia
              </span>
              <div className="spotlight-copy">
                <strong>{dailySpotlight.title}</strong>{' '}
                <span>— {dailySpotlight.genre} · toque para jogar direto</span>
              </div>
            </div>
            <button
              type="button"
              className="shelf-tab"
              style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
              onClick={() => setActiveGame(dailySpotlight)}
            >
              <Play size={14} fill="currentColor" /> Jogar Agora
            </button>
          </section>
        )}

        {error && (
          <div className="empty-state" role="alert">
            <p>Não foi possível carregar o catálogo local: {error}</p>
          </div>
        )}

        {!error && catalog && activeList.length === 0 && (
          <div className="empty-state">
            <p style={{ margin: '0 0 8px', fontWeight: 700, color: 'var(--ink)' }}>
              {shelf === 'preview'
                ? 'Nenhum build em QA / Beta no momento.'
                : 'Nenhum jogo encontrado para este filtro.'}
            </p>
            <p style={{ margin: 0, fontSize: '0.88rem' }}>
              {shelf === 'preview'
                ? 'Quando a fábrica autônoma gerar candidatos, eles aparecerão aqui para playtest imediato.'
                : 'Limpe a busca ou alterne os filtros acima.'}
            </p>
          </div>
        )}

        <section className="game-grid" aria-label="Grade de jogos">
          {activeList.map((game) => (
            <article key={`${game.shelf}-${game.slug}`} className="game-card" data-game-card={game.slug}>
              <button
                type="button"
                className="thumb-btn"
                onClick={() => setActiveGame(game)}
                aria-label={`Jogar ${game.title}`}
              >
                <img
                  src={game.thumbnailUrl}
                  alt={`Capa de ${game.title}`}
                  className="thumb-img"
                  loading="eager"
                />
                <div className="thumb-scrim" />
                <div className="thumb-badges">
                  <span
                    className={`pill ${
                      game.qa.robinStatus === 'approved' || game.qa.robinStatus === 'flagship'
                        ? 'pill-emerald'
                        : 'pill-amber'
                    }`}
                  >
                    <ShieldCheck size={12} /> {formatRobinBadge(game.qa.robinStatus)}
                  </span>
                </div>
                <span className="pill thumb-engine-pill">
                  {game.engine === 'three' ? '3D · Three.js' : '2D · Phaser'}
                </span>
                <span className="play-fab">
                  <Play size={14} fill="currentColor" /> Jogar
                </span>
              </button>

              <div className="card-body">
                <div className="card-head">
                  <div>
                    <h2 className="card-title">{game.title}</h2>
                    <p className="card-genre">{game.genre}</p>
                  </div>
                  {game.qa.score !== null && (
                    <span className="pill pill-emerald" title="Nota Blind Critic">
                      <Sparkles size={11} /> {game.qa.score}/100
                    </span>
                  )}
                </div>

                <p className="card-tagline">{game.tagline}</p>

                <div className="card-footer">
                  <div className="card-stats">
                    <span title="Melhor pontuação local">
                      <Trophy size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                      {game.topScore > 0 ? game.topScore.toLocaleString('pt-BR') : 'Sem recorde'}
                    </span>
                    <span>v{game.version}</span>
                  </div>
                  <div className="card-actions">
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => openQaDrawer(game)}
                      aria-label={`Inspecionar QA de ${game.title}`}
                    >
                      <Activity size={13} /> QA
                    </button>
                    <a
                      href={game.playUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn-ghost"
                      style={{ textDecoration: 'none' }}
                      aria-label={`Abrir ${game.title} em nova aba`}
                    >
                      <ExternalLink size={13} />
                    </a>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </section>
      </div>

      {activeGame && (
        <div
          className="player-overlay"
          ref={playerRef}
          role="dialog"
          aria-modal="true"
          aria-label={`Jogando ${activeGame.title}`}
        >
          <div className="player-topbar">
            <button type="button" className="player-back" onClick={() => setActiveGame(null)}>
              <ArrowLeft size={15} /> Biblioteca
            </button>
            <span className="player-title">{activeGame.title}</span>
            <div className="card-actions">
              <button type="button" className="btn-ghost" onClick={requestFullscreen} aria-label="Tela cheia">
                <Maximize2 size={14} />
              </button>
              <a
                href={activeGame.playUrl}
                target="_blank"
                rel="noreferrer"
                className="btn-ghost"
                style={{ textDecoration: 'none' }}
                aria-label="Abrir em aba dedicada"
              >
                <ExternalLink size={14} />
              </a>
            </div>
          </div>
          <iframe
            src={activeGame.playUrl}
            title={activeGame.title}
            className="player-frame"
            allow="autoplay; fullscreen; gamepad; clipboard-write"
          />
        </div>
      )}

      {drawerOpen && (
        <div
          className="drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Painel Studio QA e Fábrica"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <aside className="drawer-panel">
            <div className="drawer-head">
              <h3 style={{ margin: 0, fontSize: '1.1rem' }}>
                {drawerGame ? `Studio QA · ${drawerGame.title}` : 'Studio QA & Fila da Fábrica'}
              </h3>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setDrawerOpen(false)}
                aria-label="Fechar painel QA"
              >
                <X size={16} />
              </button>
            </div>

            {drawerGame && (
              <div className="drawer-card">
                <h4>Qualidade & Auditoria</h4>
                <p style={{ margin: '0 0 6px', fontSize: '0.86rem' }}>
                  Status Robin: <strong>{formatRobinBadge(drawerGame.qa.robinStatus)}</strong>
                </p>
                <p style={{ margin: '0 0 6px', fontSize: '0.86rem' }}>
                  Nota Blind Critic:{' '}
                  <strong>
                    {drawerGame.qa.score !== null ? `${drawerGame.qa.score}/100` : 'Flagship / pendente'}
                  </strong>
                  {drawerGame.qa.fpsAvg ? ` · ${drawerGame.qa.fpsAvg} FPS` : ''}
                </p>
                {drawerGame.qa.candidateSha && (
                  <p style={{ margin: '0 0 8px', fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                    SHA: <code>{drawerGame.qa.candidateSha.slice(0, 12)}</code>
                  </p>
                )}
                {drawerGame.qa.contactSheetUrl ? (
                  <img
                    src={drawerGame.qa.contactSheetUrl}
                    alt={`Contact sheet de ${drawerGame.title}`}
                    className="qa-sheet-img"
                  />
                ) : (
                  <img
                    src={drawerGame.thumbnailUrl}
                    alt={`Preview de ${drawerGame.title}`}
                    className="qa-sheet-img"
                  />
                )}
              </div>
            )}

            {catalog?.factory && (
              <div className="drawer-card">
                <h4>
                  Fila Autônoma ({catalog.factory.shipped}/{catalog.factory.total} entregues)
                </h4>
                {catalog.factory.activeItem && (
                  <p style={{ margin: '0 0 10px', fontSize: '0.84rem', color: 'var(--emerald)' }}>
                    Em andamento: <strong>{catalog.factory.activeItem.title}</strong> (
                    {catalog.factory.activeItem.stage})
                  </p>
                )}
                <ul className="queue-list">
                  {catalog.factory.items.map((it) => (
                    <li key={it.id} className="queue-item">
                      <span>{it.title}</span>
                      <span className="pill">{it.status}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </aside>
        </div>
      )}
    </ErrorBoundary>
  );
}
