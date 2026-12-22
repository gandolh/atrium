import { fetchMusic } from "../features/music-fetch/index.js";

async function main(): Promise<void> {
  const [input, ...others] = process.argv.slice(2);
  if (input === undefined || others.length > 0) {
    throw new Error('Give one song name or YouTube link, in quotes: fetch-music "<name or link>"');
  }
  const stop = new AbortController();
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => stop.abort());

  const result = await fetchMusic(input, stop.signal);
  if (!result.ok) throw new Error(result.message);
  process.stdout.write(`${result.file}\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
