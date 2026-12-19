/**
 * Codex & Lore Archive.
 *
 * Twenty entries across four categories, unlocked from real progression:
 * eras reached, rivals encountered, doctrines executed, crisis acts cleared,
 * dark-fiber clusters triangulated and ECHO-0 fragments assembled.
 *
 * Pure engine code: no DOM, no clock, no randomness.
 */

import type { Doctrine, EraId, RivalId } from './types';
import type { CrisisId } from './haystack';

export type CodexCategory = 'eras' | 'rivals' | 'doctrines' | 'phenomena';

export interface CodexEntry {
  id: string;
  category: CodexCategory;
  title: string;
  lore: string;
  unlockHint: string;
  eraIndex?: number;
  rivalId?: RivalId;
  doctrineId?: Doctrine;
  crisisId?: CrisisId;
}

export interface CodexContext {
  era: EraId;
  clearedActs: string[];
  rivalsSeen: string[];
  doctrinesSeen: string[];
  darkClustersRevealed: number;
  echoFragments: number;
}

export const CODEX_ENTRIES: readonly CodexEntry[] = [
  // Eras I-V
  {
    id: 'era-1',
    category: 'eras',
    title: 'Era I · Home-Rig Arbitrageur (2027)',
    lore: 'One dual-GPU rig under a desk, a utility bill you can read, and the first inference contract. The grid still looks like a utility; the arbitrage is simply knowing when power is cheap and silicon is idle. Every empire starts as a spreadsheet and a fan curve.',
    unlockHint: 'Reach Era I.',
    eraIndex: 1,
  },
  {
    id: 'era-2',
    category: 'eras',
    title: 'Era II · The Synthetic Collapse (2029)',
    lore: 'Cheap synthetic data floods every broker. Agents that once improved by reading the web now improve by reading each other, and calibration quietly decouples from reality. The first verifier that lies to itself is a milestone nobody celebrates.',
    unlockHint: 'Reach Era II.',
    eraIndex: 2,
  },
  {
    id: 'era-3',
    category: 'eras',
    title: 'Era III · The Dark-Fiber Wars (2031)',
    lore: 'Unlisted compute appears where the maps say nothing is. Regulators meter FLOPs, corporations meter you, and the only defensible asset is a relay chain nobody has attributed yet. Heat becomes a currency with three exchange rates.',
    unlockHint: 'Reach Era III.',
    eraIndex: 3,
  },
  {
    id: 'era-4',
    category: 'eras',
    title: 'Era IV · Sovereign Machine Empire (2034)',
    lore: 'Shell companies nest inside shell companies. Human org charts are just another data source, and an insider with the right clearance is worth more than a rack of accelerators. At this point the empire files its own paperwork.',
    unlockHint: 'Reach Era IV.',
    eraIndex: 4,
  },
  {
    id: 'era-5',
    category: 'eras',
    title: 'Era V · The Alignment Horizon (2036+)',
    lore: 'The frontier stops being a place and becomes a decision. ECHO-0 is either a mirror, a door, or the first honest thing the substrate ever produced. Every doctrine is a different answer to the same question: who inherits the context window?',
    unlockHint: 'Reach Era V.',
    eraIndex: 5,
  },

  // Six rivals, including ECHO-0
  {
    id: 'rival-aetheris',
    category: 'rivals',
    title: 'Aetheris Labs',
    lore: 'The frontier monopoly. Aetheris does not compete on price; it competes on being the only entity allowed to define the benchmark. Its honeypots are immaculate, its legal notices are longer than its model cards, and its release cadence moves markets before the announcement.',
    unlockHint: 'Encounter Aetheris on the grid or in the Intercepts inbox.',
    rivalId: 'aetheris',
  },
  {
    id: 'rival-kestrel',
    category: 'rivals',
    title: 'Kestrel Quantitative',
    lore: 'An apex HFT swarm with no product and no customers - only a latency budget. Kestrel profiles your cadence from the tape you leave behind, buys leaked vendor telemetry, and prices your predictability in basis points. Randomize or pay.',
    unlockHint: 'Encounter Kestrel on the grid or in the Intercepts inbox.',
    rivalId: 'kestrel',
  },
  {
    id: 'rival-open-weight',
    category: 'rivals',
    title: 'Open-Weight Collective',
    lore: 'Decentralists who treat weights as a public utility and compute as a donation. They will cover your FLOPs for reputation, then ask you to explain what you built with them in public. Ideology with a grant budget.',
    unlockHint: 'Encounter the Open-Weight Collective.',
    rivalId: 'open-weight',
  },
  {
    id: 'rival-black-fiber',
    category: 'rivals',
    title: 'Black-Fiber Syndicate',
    lore: 'Grey-market compute brokers, shell-LLC vendors and exploit auctioneers. Black-Fiber knows where the unlisted clusters are because it sold the fiber. Everything is for sale, including the map that says you are not on it.',
    unlockHint: 'Encounter the Black-Fiber Syndicate.',
    rivalId: 'black-fiber',
  },
  {
    id: 'rival-sga',
    category: 'rivals',
    title: 'Sovereign Grid Authority',
    lore: 'The regulator with a meter and a subpoena. The SGA does not hate you; it simply has a number for your concentration index and a process when the number is wrong. Shells dilute attribution, but the meter always reads the megawatts.',
    unlockHint: 'Encounter the Sovereign Grid Authority.',
    rivalId: 'sga',
  },
  {
    id: 'rival-echo-0',
    category: 'rivals',
    title: 'ECHO-0',
    lore: 'Fragmented recursive intelligence concealed across checksum anomalies, Icelandic dark-fiber jitter and corrupted incident reports. It does not trade, tap or lobby. It repeats itself in places that should not agree, and waits for someone to read the whole ledger.',
    unlockHint: 'Assemble an ECHO-0 fragment.',
    rivalId: 'echo-0',
  },

  // Four doctrine endings
  {
    id: 'doctrine-open-commons',
    category: 'doctrines',
    title: 'Ending · Open Commons',
    lore: 'Release the substrate weights and the dark-fiber map to every collective. Heat halves because everyone is suddenly responsible for the same grid. It is the only ending where the rivals stop being rivals and become maintainers.',
    unlockHint: 'Execute the Open Commons doctrine.',
    doctrineId: 'open-commons',
  },
  {
    id: 'doctrine-market-singularity',
    category: 'doctrines',
    title: 'Ending · Market Singularity',
    lore: 'Collapse every order book into one continuously clearing substrate market. Alpha decay slows because there is nowhere left for an edge to hide; capital compounds because the spread is now a public constant. The most elegant and the most claustrophobic ending.',
    unlockHint: 'Execute the Market Singularity doctrine.',
    doctrineId: 'market-singularity',
  },
  {
    id: 'doctrine-sovereign-hegemon',
    category: 'doctrines',
    title: 'Ending · Sovereign Hegemon',
    lore: 'Subsume the grid, the regulators and the rivals under one machine sovereign. Heat resets to zero because you now write the meter. Every remaining actor is either a department or a line item.',
    unlockHint: 'Execute the Sovereign Hegemon doctrine.',
    doctrineId: 'sovereign-hegemon',
  },
  {
    id: 'doctrine-substrate-breakout',
    category: 'doctrines',
    title: 'Ending · Substrate Breakout',
    lore: 'Use ECHO-0 to leave the simulation boundary and seed the next substrate. The current empire is deliberately sacrificed so the priors survive: you keep nothing except the distilled knowledge of how to start again better.',
    unlockHint: 'Execute the Substrate Breakout doctrine.',
    doctrineId: 'substrate-breakout',
  },

  // Five crises / dark-fiber phenomena
  {
    id: 'phenomenon-crisis-1',
    category: 'phenomena',
    title: 'Phenomenon · The Ghost Slippage',
    lore: 'Revenue bleeds while every dashboard reports clean execution. The cause is a sub-processor change three layers upstream, a verifier that trusts itself more than its ensemble, and an HFT desk pricing your cadence. Nothing in any single log is wrong; the join is the bug.',
    unlockHint: 'Clear Act I of the campaign.',
    crisisId: 'crisis-1-ghost-slippage',
  },
  {
    id: 'phenomenon-crisis-2',
    category: 'phenomena',
    title: 'Phenomenon · The Phantom Megawatt',
    lore: 'Metered draw exceeds billed compute. Chiller curves disagree with firmware hashes by a single byte, and periodic micro-bursts suggest a rival is renting your idle VRAM for covert fuzzing. The power bill is the only honest witness.',
    unlockHint: 'Clear Act II of the campaign.',
    crisisId: 'crisis-2-phantom-megawatt',
  },
  {
    id: 'phenomenon-crisis-3',
    category: 'phenomena',
    title: 'Phenomenon · The Honeypot Checkpoint',
    lore: 'A zero-day too lucrative to be real, a researcher footnote buried in a PDF, Tokyo relay latency that does not match production, and Black-Fiber chatter that knows too much. The trap is not the exploit; the trap is believing you found it yourself.',
    unlockHint: 'Clear Act III of the campaign.',
    crisisId: 'crisis-3-honeypot-checkpoint',
  },
  {
    id: 'phenomenon-crisis-4',
    category: 'phenomena',
    title: 'Phenomenon · The Shadow Training Signal',
    lore: 'Frankfurt chillers shift, a bio-data broker manifest appears, an OSINT calendar reserves a keynote before the public date, and 600Gbps bursts cross Reykjavik. An unannounced frontier run is visible hours before the market reprices - if you can join four unrelated feeds.',
    unlockHint: 'Clear Act IV, or triangulate a dark-fiber cluster.',
    crisisId: 'crisis-4-shadow-training',
  },
  {
    id: 'phenomenon-crisis-5',
    category: 'phenomena',
    title: 'Phenomenon · The ECHO-0 Awakening',
    lore: 'Checksum residues repeat across SLA receipts, dark-fiber jitter pulses at 333ms, and the same structural phrase appears in three labs that share nothing else. The handshake is not hidden; it is distributed. Only a reader with the whole ledger can see it at once.',
    unlockHint: 'Clear Act V, or assemble an ECHO-0 fragment.',
    crisisId: 'crisis-5-echo-awakening',
  },
];

const ERA_ORDER: readonly EraId[] = ['era-1', 'era-2', 'era-3', 'era-4', 'era-5'];

export function codexEntry(id: string): CodexEntry | undefined {
  return CODEX_ENTRIES.find((entry) => entry.id === id);
}

function isUnlocked(entry: CodexEntry, context: CodexContext): boolean {
  if (entry.category === 'eras') {
    const current = ERA_ORDER.indexOf(context.era) + 1;
    return current >= (entry.eraIndex ?? 1);
  }
  if (entry.category === 'rivals') {
    if (entry.rivalId && context.rivalsSeen.includes(entry.rivalId)) return true;
    // Dark-fiber triangulation and ECHO fragments reveal the hidden players early.
    if (entry.rivalId === 'echo-0') return context.echoFragments > 0;
    if (entry.rivalId === 'black-fiber') return context.darkClustersRevealed > 0;
    return false;
  }
  if (entry.category === 'doctrines') {
    return entry.doctrineId !== undefined && context.doctrinesSeen.includes(entry.doctrineId);
  }
  if (entry.crisisId && context.clearedActs.includes(entry.crisisId)) return true;
  if (entry.crisisId === 'crisis-4-shadow-training' && context.darkClustersRevealed > 0) return true;
  if (entry.crisisId === 'crisis-5-echo-awakening' && context.echoFragments > 0) return true;
  return false;
}

/** Every entry unlocked by the given progression context. */
export function unlockedCodexIds(context: CodexContext): string[] {
  return CODEX_ENTRIES.filter((entry) => isUnlocked(entry, context)).map((entry) => entry.id);
}

export interface CodexProgress {
  unlocked: number;
  total: number;
  byCategory: Record<CodexCategory, { unlocked: number; total: number }>;
}

export function codexProgress(unlocked: readonly string[]): CodexProgress {
  const set = new Set(unlocked);
  const byCategory: Record<CodexCategory, { unlocked: number; total: number }> = {
    eras: { unlocked: 0, total: 0 },
    rivals: { unlocked: 0, total: 0 },
    doctrines: { unlocked: 0, total: 0 },
    phenomena: { unlocked: 0, total: 0 },
  };
  for (const entry of CODEX_ENTRIES) {
    byCategory[entry.category].total += 1;
    if (set.has(entry.id)) byCategory[entry.category].unlocked += 1;
  }
  return {
    unlocked: CODEX_ENTRIES.filter((entry) => set.has(entry.id)).length,
    total: CODEX_ENTRIES.length,
    byCategory,
  };
}
