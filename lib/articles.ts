import fs from 'fs'
import path from 'path'
import matter from 'gray-matter'
export type { Category } from './categories'
export { categoryConfig } from './categories'
import type { Category } from './categories'

const FR_DIR = path.join(process.cwd(), 'content/articles')
const EN_DIR = path.join(process.cwd(), 'content/articles/en')

export interface Article {
  slug: string
  title: string
  category: Category
  excerpt: string
  date: string
  /** Heure de publication optionnelle, "HH:MM" heure de Paris. */
  time?: string
  /** Instant de publication (ms), calcule depuis date + time en heure de Paris. */
  publishedAt: number
  author: string
  readTime: string
  score?: number
  imageColor: string
  coverImage?: string
  seoTitle?: string
  gameName?: string
  gameNames?: string[]
  content: string
  featured?: boolean
  buyUrl?: string
  buyable?: boolean
  pdfUrl?: string
  pdfTitle?: string
  pdfPages?: number
  pdfSize?: string
}

/** Duree pendant laquelle un article marque `featured` reste dans le bandeau d'accueil. */
const FEATURED_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

/**
 * Convertit une date "YYYY-MM-DD" et une heure "HH:MM" (heure de Paris, ete
 * comme hiver) en timestamp. Sans heure, l'article est publie a minuit.
 */
export function parisTimestamp(date: string, time?: string): number {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!dm) return new Date(date).getTime()
  const tm = /^(\d{1,2}):(\d{2})$/.exec(time ?? '') ?? [null, '0', '0']
  const guess = Date.UTC(+dm[1], +dm[2] - 1, +dm[3], +tm[1]!, +tm[2]!)
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Paris', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(guess))
  const get = (type: string) => Number(parts.find((x) => x.type === type)?.value)
  const asParis = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'))
  return guess - (asParis - guess)
}

/** Un article programme (date ou heure dans le futur) reste invisible partout. */
export function isPublished(a: Pick<Article, 'publishedAt'>, now = Date.now()): boolean {
  return a.publishedAt <= now
}

/** Bandeau d'accueil : l'article `featured` le plus recent s'il a moins de 7 jours, sinon le plus recent tout court. */
export function pickFeatured(all: Article[], now = Date.now()): Article | null {
  return all.find((a) => a.featured && now - a.publishedAt < FEATURED_MAX_AGE_MS) ?? all[0] ?? null
}

function contentDir(locale = 'fr') {
  return locale === 'en' ? EN_DIR : FR_DIR
}

function parseFile(slug: string, locale = 'fr'): Article | null {
  try {
    const dir = contentDir(locale)
    const fullPath = path.join(dir, `${slug}.md`)

    // English fallback to French if translation doesn't exist
    if (locale === 'en' && !fs.existsSync(fullPath)) {
      return parseFile(slug, 'fr')
    }

    const fileContents = fs.readFileSync(fullPath, 'utf8')
    const { data, content } = matter(fileContents)

    return {
      slug,
      title: data.title as string,
      category: data.category as Category,
      excerpt: data.excerpt as string,
      date: data.date as string,
      time: data.time ? String(data.time) : undefined,
      publishedAt: parisTimestamp(String(data.date), data.time ? String(data.time) : undefined),
      author: data.author as string,
      readTime: data.readTime as string,
      score: data.score as number | undefined,
      imageColor: (data.image_color as string) || 'from-zinc-900 to-zinc-800',
      coverImage: data.coverImage as string | undefined,
      seoTitle: data.seoTitle as string | undefined,
      gameName: data.gameName as string | undefined,
      gameNames: data.gameNames as string[] | undefined,
      content,
      featured: (data.featured as boolean) ?? false,
      buyUrl: data.buyUrl as string | undefined,
      buyable: data.buyable as boolean | undefined,
      pdfUrl: data.pdfUrl as string | undefined,
      pdfTitle: data.pdfTitle as string | undefined,
      pdfPages: data.pdfPages as number | undefined,
      pdfSize: data.pdfSize as string | undefined,
    }
  } catch {
    return null
  }
}

export function getAllArticles(locale = 'fr'): Article[] {
  if (!fs.existsSync(FR_DIR)) return []

  // Always enumerate slugs from the FR directory (source of truth)
  const slugs = fs
    .readdirSync(FR_DIR)
    .filter((name) => name.endsWith('.md') && !name.startsWith('_'))
    .map((name) => name.replace(/\.md$/, ''))

  const now = Date.now()
  const articles = (slugs
    .map((slug) => parseFile(slug, locale))
    .filter(Boolean) as Article[])
    .filter((a) => isPublished(a, now))

  // Plus recent d'abord ; a egalite (meme jour sans heure), ordre des fichiers.
  return articles.sort((a, b) => b.publishedAt - a.publishedAt)
}

export function getArticlesByCategory(category: Category, locale = 'fr'): Article[] {
  return getAllArticles(locale).filter((a) => a.category === category)
}

export function getFeaturedArticle(locale = 'fr'): Article | null {
  return pickFeatured(getAllArticles(locale))
}

export function getArticleBySlug(slug: string, locale = 'fr'): Article | null {
  const article = parseFile(slug, locale)
  return article && isPublished(article) ? article : null
}

export function getRelatedArticles(
  currentSlug: string,
  category: Category,
  locale = 'fr',
  limit = 3
): Article[] {
  return getAllArticles(locale)
    .filter((a) => a.category === category && a.slug !== currentSlug)
    .slice(0, limit)
}

export function getArticlesByGame(
  gameName: string,
  currentSlug: string,
  locale = 'fr',
  limit = 4
): Article[] {
  const lower = gameName.toLowerCase()
  return getAllArticles(locale)
    .filter(
      (a) =>
        a.slug !== currentSlug &&
        (a.gameName?.toLowerCase() === lower ||
          a.gameNames?.some((n) => n.toLowerCase() === lower))
    )
    .slice(0, limit)
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function extractHeadings(content: string): { text: string; id: string }[] {
  const headings: { text: string; id: string }[] = []
  for (const line of content.split('\n')) {
    const m = line.match(/^##\s+(.+?)\s*$/)
    if (m) {
      const text = m[1].replace(/\*\*/g, '').replace(/`/g, '').trim()
      headings.push({ text, id: slugifyHeading(text) })
    }
  }
  return headings
}

export function getAllSlugs(): string[] {
  if (!fs.existsSync(FR_DIR)) return []
  return fs
    .readdirSync(FR_DIR)
    .filter((name) => name.endsWith('.md') && !name.startsWith('_'))
    .map((name) => name.replace(/\.md$/, ''))
}

export function formatDate(dateStr: string): string {
  const date = new Date(dateStr)
  return date.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

// --- Pages par jeu (hub SEO ciblant le nom nu du jeu) ---

export interface GameGroup {
  name: string
  slug: string
  articles: Article[]
}

export function slugifyGame(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function collectGameNames(a: Article): string[] {
  const names = new Set<string>()
  if (a.gameName) names.add(a.gameName)
  a.gameNames?.forEach((n) => names.add(n))
  return Array.from(names)
}

// Regroupe les articles par jeu. On ne crée un hub que pour les jeux ayant
// au moins un test ou une preview (les rubriques réellement centrées sur un jeu).
export function getAllGames(locale = 'fr'): GameGroup[] {
  const articles = getAllArticles(locale) // déjà triés par date décroissante
  const map = new Map<string, GameGroup>()

  for (const a of articles) {
    for (const name of collectGameNames(a)) {
      const slug = slugifyGame(name)
      if (!slug) continue
      const existing = map.get(slug)
      if (existing) {
        existing.articles.push(a)
      } else {
        map.set(slug, { name, slug, articles: [a] })
      }
    }
  }

  // Un hub regroupe TOUTE la couverture d'un jeu : un dossier, une actu
  // industrie ou un article cinema suffisent à le justifier.
  return Array.from(map.values())
}

export function getGameBySlug(slug: string, locale = 'fr'): GameGroup | null {
  return getAllGames(locale).find((g) => g.slug === slug) ?? null
}
