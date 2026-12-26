// Hand-in program for Last Mile: Lantern Row. Copies the static game and
// its real screenshots to the output folder, then writes the dossier the
// judge reads, using the kit's vendored builder unchanged. Deterministic:
// two runs produce the same bytes.

import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, type DossierCaps } from "./vendor/makefun-game.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

// The grader's own caps, mirrored so a local run refuses what it would.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(join(outDir, "screenshots"), { recursive: true });
cpSync(join(here, "game"), join(outDir, "game"), { recursive: true });
if (existsSync(join(here, "screenshots"))) {
  cpSync(join(here, "screenshots"), join(outDir, "screenshots"), { recursive: true });
}
writeFileSync(join(outDir, "dossier.json"), buildDossier(outDir, caps));
console.log("Last Mile: Lantern Row handed in -> " + outDir);
