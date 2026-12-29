// Places in the CWTS Leiden Ranking Open Edition 2026 (CC0, https://doi.org/10.5281/zenodo.23598718), a world ranking whose
// data may be used freely. It measures research and nothing else, and the screens say so.
// The place: by the number of publications among the 10% most cited of their field (P_top_10), all sciences, 2021-2024,
// core publications, fractional counting, of all universities in the file. The second number is the place in the country.
// An institution that is not in the file has published less than it asks for: that says nothing about its teaching.
import type { University } from './catalog.ts';

export const RANKING = { year: 2026, of: 3049, url: 'https://open.leidenranking.com/ranking/2026/list' } as const;

const PLACES: Record<string, readonly [world: number, country: number]> = {
  catholic: [590, 15], // Catholic University of Korea, ror.org/01fpnj063
  changwon: [2153, 56], // Changwon National University, ror.org/04ts4qa58
  chonnam: [591, 16], // Chonnam National University, ror.org/05kzjxq56
  chosun: [1351, 36], // Chosun University, ror.org/01zt9a375
  chungang: [475, 11], // Chung-Ang University, ror.org/01r024a98
  'daegu-catholic': [2490, 62], // Daegu Catholic University, ror.org/04fxknd68
  dankook: [1123, 32], // Dankook University, ror.org/058pdbn81
  donga: [1737, 50], // Dong-a University, ror.org/03qvtpc38
  dongguk: [746, 22], // Dongguk University, ror.org/057q6n778
  eulji: [2230, 57], // Eulji University, ror.org/005bty106
  ewha: [768, 23], // Ewha Womans University, ror.org/053fp5c05
  gachon: [514, 14], // Gachon University, ror.org/03ryywt80
  gnu: [832, 26], // Gyeongsang National University, ror.org/00saywf64
  hallym: [998, 29], // Hallym University, ror.org/03sbhge02
  hanyang: [280, 6], // Hanyang University, ror.org/046865y68
  hufs: [2329, 60], // Hankuk University of Foreign Studies, ror.org/051q2m369
  incheon: [1374, 37], // Incheon National University, ror.org/02xf7p935
  inha: [739, 21], // Inha University, ror.org/01easw929
  inje: [1397, 39], // Inje University, ror.org/04xqwq985
  jeonbuk: [679, 19], // Jeonbuk National University, ror.org/05q92br09
  kaist: [232, 5], // Korea Advanced Institute of Science and Technology, ror.org/05apxxy63
  kassel: [1399, 55], // University of Kassel, ror.org/04zc7p361
  kongju: [1850, 52], // Kongju National University, ror.org/0373nm262
  konkuk: [792, 25], // Konkuk University, ror.org/025h1m602
  kookmin: [1646, 48], // Kookmin University, ror.org/0049erg63
  korea: [193, 4], // Korea University, ror.org/047dqcg40
  kwangwoon: [1386, 38], // Kwangwoon University, ror.org/02e9zc863
  kyunghee: [326, 7], // Kyung Hee University, ror.org/01zqcg218
  naples: [125, 3], // University of Naples Federico II, ror.org/05290cv24
  passau: [2238, 70], // University of Passau, ror.org/05ydjnb78
  polimi: [221, 7], // Politecnico di Milano, ror.org/01nffqt88
  polito: [359, 12], // Politecnico di Torino, ror.org/00bgk9508
  postech: [493, 12], // Pohang University of Science and Technology, ror.org/04xysgw12
  pusan: [470, 10], // Pusan National University, ror.org/01an57a31
  'rwth-aachen': [224, 5], // RWTH Aachen University, ror.org/04xfq0f34
  sapienza: [95, 1], // Sapienza University of Rome, ror.org/02be6w209
  scnu: [2324, 59], // Sunchon National University, ror.org/043jqrs76
  sejong: [512, 13], // Sejong University, ror.org/00aft1q37
  seoultech: [1242, 34], // Seoul National University of Science and Technology, ror.org/00chfja07
  skku: [176, 3], // Sungkyunkwan University, ror.org/04q78tk20
  sogang: [1518, 45], // Sogang University, ror.org/056tn4839
  soonchunhyang: [1144, 33], // Soonchunhyang University, ror.org/03qjsrb10
  soongsil: [1493, 44], // Soongsil University, ror.org/017xnm587
  'uni-bremen': [912, 41], // University of Bremen, ror.org/04ers2y35
  'uni-hamburg': [199, 4], // Universität Hamburg, ror.org/00g30e956
  'uni-leipzig': [450, 22], // Leipzig University, ror.org/03s7gtk40
  'uni-stuttgart': [711, 33], // University of Stuttgart, ror.org/04vnq7t77
  unist: [603, 18], // Ulsan National Institute of Science and Technology, ror.org/017cjz748
  'university-of-ulsan': [599, 17], // University of Ulsan, ror.org/02c2f8975
  uos: [1473, 42], // University of Seoul, ror.org/05en5nh73
  yonsei: [104, 2], // Yonsei University, ror.org/01wjejq96
};

export interface Rank {
  /** Whose ranking it is; that of QS only where our staff entered it by hand. */
  by: 'leiden' | 'qs';
  world: number;
  country?: number;
  url?: string;
}
type Ranked = Pick<University, 'slug' | 'qs_rank' | 'qs_url' | 'demo'>;
export function rankOf(u: Ranked): Rank | null {
  const place = !u.demo && Object.hasOwn(PLACES, u.slug) ? PLACES[u.slug] : undefined;
  if (place) return { by: 'leiden', world: place[0], country: place[1], url: RANKING.url };
  return u.qs_rank ? { by: 'qs', world: u.qs_rank, ...(u.qs_url ? { url: u.qs_url } : {}) } : null;
}
/** For sorting: those without a place come last. */
export const placeOf = (u: Ranked) => rankOf(u)?.world ?? Infinity;
