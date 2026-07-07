import { CATS } from './data.js'

export function CategoryNav({ lang }) {
  return (
    <nav className="nav">
      {CATS.map((c) => (
        <a
          key={c.key}
          href={`#cat-${c.key}`}
          onClick={(e) => {
            e.preventDefault()
            document.getElementById(`cat-${c.key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }}
        >
          {c.icon} {c.name[lang]}
        </a>
      ))}
    </nav>
  )
}
