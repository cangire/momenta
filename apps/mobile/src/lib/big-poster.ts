/** Kapakların geniş gösterildiği yerlerde (ana sayfa kapağı, akış) kaynağın daha büyük boyu; tanınmayan adres aynen döner. */
export function bigPoster(url: string): string {
  if (/^https:\/\/image\.tmdb\.org\/t\/p\/w\d+\//.test(url)) return url.replace(/\/t\/p\/w\d+\//, "/t/p/w780/");
  if (url.startsWith("https://images.igdb.com/")) return url.replace(/\/t_cover_[a-z0-9_]+\//, "/t_720p/");
  if (url.includes(".anilist.co/")) return url.replace("/cover/medium/", "/cover/large/");
  return url;
}
