import { Reveal, StaggerGroup } from '../shared/motion.jsx'

// Static content port of hub.html's hard-coded hackathon info section. Separate from
// public/chacha/data/hackathon.json, which drives the chacha app's own Hackathon tab —
// these are two different data sources by design.
export function HackathonCard({ lang }) {
  const isKo = lang === 'ko'
  return (
    <Reveal as="section" className="cat" id="cat-hack">
      <div className="cat-head">
        <span className="cat-dot" style={{ background: 'var(--hack)' }} />
        <h2>🏆 {isKo ? '해커톤 & 실전 프로젝트' : 'Hackathon & Praxisprojekte'}</h2>
      </div>
      <p className="cat-sub">
        {isKo
          ? '브라우저 밖에서 실행하는 실제 파이프라인·지도 대시보드 (터미널에서).'
          : 'Echte Pipelines/Karten-Dashboards außerhalb des Browsers (Terminal).'}
      </p>
      <StaggerGroup className="grid" once>
        {[
          {
            title: '🐘 PostgreSQL 16 실전 (Meisterweg ③)',
            body: isKo
              ? 'EXPLAIN·인덱스·트리거·RLS·파티셔닝·동시성 — 브라우저 밖 진짜 PG16'
              : 'EXPLAIN, Indizes, Trigger, RLS, Partitionierung, Concurrency — echtes PG16',
            code: ['projects/postgres-advanced', 'RUN.md ⑥'],
          },
          {
            title: '🚀 hackathon-kit',
            body: 'FETCH→CLEAN→VALIDATE→ANALYZE→DASHBOARD',
            code: ['make demo', 'npm run audit:hackathon'],
          },
          {
            title: '🗺️ Flagship Geo 6종',
            body: isKo ? '실제 오픈지오데이터 → SVG 코로플레스 대시보드' : 'Offene Geodaten → SVG-Choropleth',
            code: ['--skip-fetch', isKo ? '오프라인 실행' : 'offline'],
          },
          {
            title: `📚 ${isKo ? '가이드' : 'Guides'}`,
            body: 'HACKATHON.md · ROADMAP.md · RUN.md',
            code: [],
          },
        ].map((card) => (
          <div className="info-card" key={card.title}>
            <b>{card.title}</b>
            {card.body}
            {card.code.length > 0 && (
              <>
                <br />
                {card.code.map((c, i) => (
                  <span key={c}>
                    {i > 0 && ' · '}
                    <code>{c}</code>
                  </span>
                ))}
              </>
            )}
          </div>
        ))}
      </StaggerGroup>
    </Reveal>
  )
}
