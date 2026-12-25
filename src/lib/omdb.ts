export interface OMDBMovie {
  Title: string
  Year: string
  imdbID: string
  Type: string
  Poster: string
}

export interface OMDBMovieDetails extends OMDBMovie {
  Genre: string
  Director: string
  Actors: string
  Plot: string
  Language: string
  Country: string
  Awards: string
  Metascore: string
  imdbRating: string
  Runtime: string
  /** Series only */
  totalSeasons?: string
}

const API_KEY = process.env.NEXT_PUBLIC_OMDB_API_KEY
const BASE_URL = 'https://www.omdbapi.com'

/** Films and series. */
export async function searchMovies(query: string): Promise<OMDBMovie[]> {
  if (!API_KEY) {
    throw new Error('OMDB API key is not configured')
  }

  const response = await fetch(
    `${BASE_URL}/?apikey=${API_KEY}&s=${encodeURIComponent(query)}`
  )

  if (!response.ok) {
    throw new Error('Failed to search movies')
  }

  const data = await response.json()

  if (data.Response === 'False') {
    return []
  }

  return ((data.Search || []) as OMDBMovie[]).filter((item) => item.Type === 'movie' || item.Type === 'series')
}

export async function getMovieDetails(imdbId: string): Promise<OMDBMovieDetails> {
  if (!API_KEY) {
    throw new Error('OMDB API key is not configured')
  }

  const response = await fetch(
    `${BASE_URL}/?apikey=${API_KEY}&i=${imdbId}&plot=full`
  )

  if (!response.ok) {
    throw new Error('Failed to fetch movie details')
  }

  const data = await response.json()

  if (data.Response === 'False') {
    throw new Error(data.Error || 'Movie not found')
  }

  return data
}

export function mapOMDBToMovieFormData(omdbMovie: OMDBMovieDetails) {
  return {
    title: omdbMovie.Title,
    year: parseInt(omdbMovie.Year) || undefined,
    genre: omdbMovie.Genre || undefined,
    actors: omdbMovie.Actors || undefined,
    director: omdbMovie.Director || undefined,
    plot: omdbMovie.Plot || undefined,
    poster: omdbMovie.Poster || undefined,
    imdb_id: omdbMovie.imdbID || undefined,
    runtime: omdbMovie.Runtime || undefined,
    language: omdbMovie.Language || undefined,
    country: omdbMovie.Country || undefined,
    awards: omdbMovie.Awards || undefined,
    metascore: omdbMovie.Metascore || undefined,
    imdb_rating: omdbMovie.imdbRating || undefined,
    status: 'watchlist' as const,
    notes: undefined,
    // Only series have this; it is how the app tells them apart.
    seasons: omdbMovie.Type === 'series' ? Math.max(1, parseInt(omdbMovie.totalSeasons ?? '') || 1) : undefined,
  }
}

export interface OMDBEpisode {
  number: number
  title: string | null
  aired_on: string | null
  imdb_id: string | null
}

const isoDate = (value?: string) => (value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null)

export async function getSeason(seriesId: string, season: number): Promise<OMDBEpisode[]> {
  const response = await fetch(`${BASE_URL}/?apikey=${API_KEY}&i=${seriesId}&Season=${season}`)
  if (!response.ok) throw new Error('Failed to fetch the season')
  const data = await response.json()
  if (data.Response === 'False') throw new Error(data.Error || 'Season not found')

  const numbers = new Set<number>()
  return ((data.Episodes || []) as Array<Record<string, string>>).flatMap((item) => {
    const number = parseInt(item.Episode)
    if (!Number.isFinite(number) || numbers.has(number)) return []
    numbers.add(number)
    return [{ number, title: item.Title && item.Title !== 'N/A' ? item.Title : null, aired_on: isoDate(item.Released), imdb_id: item.imdbID || null }]
  })
}

/** Official running time of one episode, if OMDb knows it. */
export async function getEpisodeMinutes(imdbId: string): Promise<number | null> {
  const response = await fetch(`${BASE_URL}/?apikey=${API_KEY}&i=${imdbId}`)
  if (!response.ok) return null
  const data = await response.json()
  return parseInt(data.Runtime) || null
}
