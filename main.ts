// Token Radar entrypoint. Reads the sealed snapshot, values every
// pre-token candidate with the model in lib/model.ts, writes board.json,
// copies the static dashboard and screenshots, emits the dashboard data
// file, and writes dossier.json with the kit's buildDossier.
//
// Local run:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
// In the grader the defaults apply: /input/snapshot.json and /output.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBoard, boardIssue, parseSnapshot, peerStats } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

function argValue(name: string, fallback: string): string {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === `--${name}` && argv[i + 1]) return argv[i + 1]!;
    if (argv[i]!.startsWith(`--${name}=`)) return argv[i]!.slice(name.length + 3);
  }
  return fallback;
}

const inputArg = argValue('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
const outDir = argValue('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const rows = buildBoard(snapshot);
const issue = boardIssue(rows, snapshot);
if (issue !== null) throw new Error(`board refused: ${issue}`);
const peers = peerStats(snapshot);

mkdirSync(outDir, { recursive: true });

const board = {
  title: 'Token Radar: implied value of protocols that record no token',
  as_of: snapshot.as_of,
  source: snapshot.source,
  floor_usd: snapshot.floor_usd,
  method: 'implied = TVL x shrunk category peer mcap/TVL median x dampened 7d momentum x maturity x chain breadth; token-bearing protocols are peers only, never rows',
  global_peer_median: Number(peers.globalMedian.toFixed(4)),
  global_peer_count: peers.globalPeers,
  rows: rows.map((r) => ({
    slug: r.slug,
    name: r.name,
    rank: r.rank,
    implied_value_usd: r.implied_value_usd,
    farm_steps: r.farm_steps,
    category: r.category,
    chains: r.chains,
    tvl_usd: r.tvl_usd,
    change_7d: r.change_7d,
    age_days: r.age_days,
    watchlist: r.watchlist,
    multiple: Number(r.multiple.toFixed(4)),
    confidence: r.confidence,
    low_usd: r.low_usd,
    high_usd: r.high_usd,
  })),
};
writeFileSync(join(outDir, 'board.json'), JSON.stringify(board, null, 1) + '\n');

function copyTree(from: string, to: string): string[] {
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const entry of readdirSync(from).sort()) {
    const src = join(from, entry);
    const dst = join(to, entry);
    if (statSync(src).isDirectory()) copied.push(...copyTree(src, dst));
    else {
      copyFileSync(src, dst);
      copied.push(dst);
    }
  }
  return copied;
}

copyTree(join(here, 'dashboard'), join(outDir, 'dashboard'));
const shots = copyTree(join(here, 'screenshots'), join(outDir, 'screenshots'));

// Compact tuples keep the generated data file small enough that the
// dossier text still shows the whole dashboard source.
// [slug, name, category, chains, tvl, change7d, ageDays, watch, implied,
//  low, high, multiple, peerMedian, peerCount, momentum, maturity,
//  breadth, confidence]
const data = {
  asOf: snapshot.as_of,
  floor: snapshot.floor_usd,
  globalMedian: Number(peers.globalMedian.toFixed(4)),
  globalPeers: peers.globalPeers,
  protocols: snapshot.protocols.length,
  rows: rows.map((r) => [
    r.slug, r.name, r.category, r.chains.join('|'), r.tvl_usd,
    r.change_7d, r.age_days, r.watchlist ? 1 : 0, r.implied_value_usd,
    r.low_usd, r.high_usd, Number(r.multiple.toFixed(3)),
    Number(r.peer_median.toFixed(3)), r.peer_count,
    Number(r.momentum.toFixed(3)), Number(r.maturity.toFixed(3)),
    Number(r.breadth.toFixed(3)), r.confidence,
  ]),
};
writeFileSync(
  join(outDir, 'dashboard', 'data.js'),
  `window.RADAR=${JSON.stringify(data)};\n`,
);

if (shots.length < 3) throw new Error(`only ${shots.length} screenshots copied, need at least 3`);
if (!existsSync(join(outDir, 'dashboard', 'index.html'))) {
  throw new Error('dashboard/index.html missing after copy');
}

writeFileSync(
  join(outDir, 'dossier.json'),
  buildDossier(outDir, {
    text_max_bytes: 65_536,
    screenshots: { max: 4, max_bytes: 524_288 },
    dashboard: { max_files: 400, max_bytes: 4_194_304 },
  }),
);

console.log(`token radar: ${rows.length} rows, watchlist ${rows.filter((r) => r.watchlist).length}/${snapshot.watchlist.length}, top ${rows[0]!.name} $${rows[0]!.implied_value_usd.toLocaleString('en-US')}`);
