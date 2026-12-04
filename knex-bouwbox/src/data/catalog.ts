// Start catalogue: official booklets, always linked to their original source.
// Generated from catalogus.csv (see tests/catalog.test.ts, which keeps them in sync).
export type Category = 'bouwset' | 'achtbaan-kermis' | 'education'

export interface CatalogItem {
  code: string
  name: string
  category: Category
  url: string
  /** Size in MB, measured December 2026; shown before downloading. */
  mb?: number
  /** The link no longer leads to a PDF. */
  broken?: boolean
}

export const CATEGORIES: { id: Category | 'all'; label: string }[] = [
  { id: 'all', label: 'Alles' },
  { id: 'bouwset', label: 'Bouwsets' },
  { id: 'achtbaan-kermis', label: 'Achtbanen & kermis' },
  { id: 'education', label: 'School' },
]

const BF = 'https://basicfun.com/wp-content/uploads/'
const WBF = 'https://www.basicfun.com/wp-content/uploads/'

export const CATALOG: CatalogItem[] = [
  { code: '13419', name: '70 Model Building Set', category: 'bouwset', url: BF + '2023/02/13419-KNEX-70-Model.pdf', mb: 6.5 },
  { code: '17435', name: '70 Model Classic Construction', category: 'bouwset', url: BF + '2023/02/70-Model-Classic-Construction-17435.pdf', mb: 10 },
  { code: '13465', name: '52 Model Building Set', category: 'bouwset', url: BF + '2023/02/13465-KNEX-52-Model.pdf', mb: 6 },
  { code: '12418', name: '35 Model Ultimate', category: 'bouwset', url: BF + '2023/04/12418-KNEX-35-Model-Ultimate.pdf', mb: 3.8 },
  { code: '12575', name: 'Super Value Tub', category: 'bouwset', url: WBF + '2023/02/12575-KNEX-Super-Value-Tub.pdf', mb: 4.8 },
  { code: '12462', name: 'Deluxe Value Tub', category: 'bouwset', url: WBF + '2023/02/12462-Deluxe-Value-Tub-Core-Instructions.pdf', mb: 8 },
  { code: '16511', name: 'Creation Zone', category: 'bouwset', url: BF + '2023/02/16511_INX01_Creation_Zone_V06.pdf', mb: 14 },
  { code: '17010', name: 'Imagine Builder Basics', category: 'bouwset', url: BF + '2023/02/17010-Imagine-Builder-Basics.pdf', mb: 9 },
  { code: '12417', name: 'Innovation Station', category: 'bouwset', url: WBF + '2023/02/Innovation-Station-12417.pdf', mb: 5 },
  { code: '85043', name: 'Motorized Models', category: 'bouwset', url: BF + '2023/02/85043-KNEX-Motorized-Models-Building-Set-INX-04-2020.pdf', mb: 7 },
  { code: '17029', name: 'Custom Cruisers', category: 'bouwset', url: WBF + '2025/11/425014-17029-INX-Custom-Cruisers-Building-Set-V02-04-2025.pdf', mb: 1.5 },
  { code: '34485', name: 'Beasts Alive Stompz', category: 'bouwset', url: BF + '2023/02/Beasts-Alive-Stompz-34485.pdf', mb: 6 },
  { code: '12457', name: 'Cyber-X C5 Neostrike (extra modellen)', category: 'bouwset', url: BF + '2023/02/12457-Cyber-X-C5-Neostrike-Building-Set-Alternate.pdf', mb: 3 },
  { code: '15146', name: 'Twisted Lizard achtbaan', category: 'achtbaan-kermis', url: WBF + '2023/02/15146-KNEX-Twisted-Lizard.pdf', mb: 8 },
  { code: '17038', name: 'Hornet Swarm achtbaan', category: 'achtbaan-kermis', url: WBF + '2023/02/Hornet-Swarm-Roller-Coaster-17038.pdf', mb: 17 },
  { code: '27146', name: 'T-Rex Fury achtbaan', category: 'achtbaan-kermis', url: WBF + '2023/02/27146-KNEX-T-Rex-Fury-Roller-Coaster.pdf', mb: 9 },
  { code: '12084', name: 'Octopus Whirl', category: 'achtbaan-kermis', url: WBF + '2023/02/Collect-and-Build-Amusement-Park-3-Octopus-Whirl-12084.pdf', mb: 5 },
  { code: '11721', name: 'Swing Ride', category: 'achtbaan-kermis', url: 'https://knex.parts/wp-content/uploads/manuals/Swing-Ride11721.pdf', broken: true },
  { code: '78600', name: 'Exploring Machines (uitleg over machines)', category: 'education', url: WBF + '2023/02/78600-Education-Exploring-Machines-Teachers-Guide.pdf', mb: 4 },
  { code: '78610', name: 'Simple Machines: hefbomen en katrollen', category: 'education', url: WBF + '2023/02/78610-KNEX-EDUCATION-STEM-Introduction-to-Simple-Machines-Levers-Pulleys.pdf', mb: 2 },
  { code: '78620', name: 'Simple Machines: wielen en hellingen', category: 'education', url: BF + '2023/02/78620-KNEX-EDUCATION-STEM-Introduction-to-Simple-Machines-Wheels-Axles-and-Inclined-Planes.pdf', mb: 2 },
]

/** Search on name or set number; ignores case and accents. Best matches first. */
export function searchCatalog(items: CatalogItem[], query: string, category: Category | 'all' = 'all'): CatalogItem[] {
  const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const q = norm(query).trim()
  const words = q.split(/\s+/).filter(Boolean)
  const score = (it: CatalogItem) => {
    if (!q) return 0
    if (it.code.startsWith(q)) return 0
    if (norm(it.name).startsWith(q)) return 1
    if (words.every((w) => norm(it.name).includes(w))) return 2
    return 3
  }
  return items
    .filter((it) => (category === 'all' || it.category === category) && words.every((w) => norm(`${it.name} ${it.code}`).includes(w)))
    .map((it, i) => ({ it, i, s: score(it) }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.it)
}
