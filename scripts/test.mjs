// Runs every tests/*.test.ts and tests/*.test.mjs. The TypeScript tests are bundled in one esbuild call (they share
// most of their modules and the big data files, which are then parsed once), and the files that took longest last
// time start first, so a slow file does not begin when the others are already done.
import { build } from "esbuild";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

// A test reporter that sums the top-level test durations per file and writes { file: ms } as JSON.
const REPORTER = `export default async function* (kilde) {
  const tider = {};
  for await (const { type, data } of kilde) {
    if ((type === "test:pass" || type === "test:fail") && data.nesting === 0 && data.file) {
      tider[data.file] = (tider[data.file] ?? 0) + (data.details?.duration_ms ?? 0);
    }
  }
  yield JSON.stringify(tider);
}
`;

// Route tests call the real API routes: `server-only` becomes an empty module, and the Supabase session and client
// an in-memory stand-in (tests/fixtures/falsk-supabase.ts). No test reaches the real database.
const FALSK_SUPABASE = path.resolve("tests/fixtures/falsk-supabase.ts");
const rutetester = {
  name: "rutetester",
  setup(b) {
    b.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "tom" }));
    b.onLoad({ filter: /.*/, namespace: "tom" }, () => ({ contents: "", loader: "js" }));
    b.onResolve({ filter: /^@\/lib\/supabase\/(innlogget|server)$/ }, () => ({ path: FALSK_SUPABASE }));
  },
};

const TIDER = path.resolve("node_modules/.cache/thodh-tests/tider.json");
// `node scripts/test.mjs tests/a.test.ts tests/b.test.mjs` runs only those files.
const valgt = process.argv.slice(2).map((a) => path.basename(a));
const tester = (await readdir("tests")).filter((f) => /\.test\.(ts|mjs)$/.test(f) && (!valgt.length || valgt.includes(f))).sort();
if (!tester.length) throw new Error(`Fant ingen tester: ${valgt.join(", ")}`);

const temporary = await mkdtemp(path.join(tmpdir(), "thodh-tests-"));
try {
  const ts = tester.filter((f) => f.endsWith(".ts"));
  // 6/7-Stegern's key shards and stegern-lastere.ts are build output, not in git. The bundle reaches them (through
  // klient-verifisering.ts) and stegern-dager.test.ts checks them, so they are built fresh from the lists first.
  if (ts.length) {
    const skar = spawnSync(process.execPath, ["scripts/stegern-bygg-indeks.mjs"], { stdio: "inherit" });
    if (skar.status !== 0) throw new Error("scripts/stegern-bygg-indeks.mjs feilet");
  }
  await build({
    entryPoints: ts.map((f) => `tests/${f}`),
    outdir: temporary,
    outExtension: { ".js": ".mjs" },
    bundle: true,
    splitting: true,
    platform: "node",
    format: "esm",
    logLevel: "warning",
    plugins: [rutetester],
  });
  const fil = (f) => (f.endsWith(".ts") ? path.join(temporary, f.replace(/\.ts$/, ".mjs")) : path.join("tests", f));
  const tidligere = JSON.parse(await readFile(TIDER, "utf8").catch(() => "{}"));
  const rekkefolge = [...tester].sort((a, b) => (tidligere[b] ?? 0) - (tidligere[a] ?? 0));

  const reporter = path.join(temporary, "tider-reporter.mjs");
  await writeFile(reporter, REPORTER);
  const tiderUt = path.join(temporary, "tider.json");
  const result = spawnSync(
    process.execPath,
    ["--test", "--test-reporter=spec", "--test-reporter-destination=stdout", `--test-reporter=${pathToFileURL(reporter).href}`, `--test-reporter-destination=${tiderUt}`, ...rekkefolge.map(fil)],
    { stdio: "inherit" },
  );
  process.exitCode = result.status ?? 1;

  // Remember how long each file took, keyed by its name in tests/, for the order next time.
  const malt = JSON.parse(await readFile(tiderUt, "utf8").catch(() => "{}"));
  const navn = new Map(tester.map((f) => [path.resolve(fil(f)), f]));
  const nye = { ...tidligere };
  for (const [ut, ms] of Object.entries(malt)) if (navn.has(path.resolve(ut))) nye[navn.get(path.resolve(ut))] = Math.round(ms);
  await mkdir(path.dirname(TIDER), { recursive: true });
  await writeFile(TIDER, `${JSON.stringify(nye, null, 1)}\n`);
} finally {
  // Only remove the dedicated directory created for this test run.
  if (path.dirname(temporary) !== path.resolve(tmpdir()) || !path.basename(temporary).startsWith("thodh-tests-")) {
    throw new Error("Unexpected test directory");
  }
  await rm(temporary, { recursive: true, force: true });
}
