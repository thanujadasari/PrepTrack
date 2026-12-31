import { CodeChefService, CodeforcesService, GeeksforGeeksService, HackerRankService, LeetCodeService } from './platforms'

export const services = [new LeetCodeService(), new HackerRankService(), new GeeksforGeeksService(), new CodeChefService(), new CodeforcesService()]
export const serviceFor = (id: string) => services.find((s) => s.id === id)!
export const SYNCABLE = services.filter((s) => s.access.sync).map((s) => s.id)
