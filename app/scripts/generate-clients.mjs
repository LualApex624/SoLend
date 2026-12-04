// Renders the TypeScript clients from the IDLs that `anchor build` writes.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { rootNodeFromAnchor } from "@codama/nodes-from-anchor";
import { renderVisitor } from "@codama/renderers-js";
import { createFromRoot } from "codama";

const appFolder = fileURLToPath(new URL("..", import.meta.url));

const readIdl = (program) =>
  JSON.parse(readFileSync(new URL(`../../target/idl/${program}.json`, import.meta.url), "utf8"));

for (const [program, folder] of [
  ["solend", "solend"],
  ["demo_oracle", "demo-oracle"],
]) {
  const codama = createFromRoot(rootNodeFromAnchor(readIdl(program)));
  await codama.accept(
    renderVisitor(appFolder, {
      generatedFolder: `src/generated/${folder}`,
      // The dependency list is pinned by hand in package.json.
      syncPackageJson: false,
      // Lets Node run the localnet scripts on the same clients without a build step.
      importExtension: "ts",
      erasableSyntax: true,
    }),
  );
}

// Vite only replaces the dotted form of this variable, the browser has no `process`.
for (const entry of readdirSync(new URL("../src/generated", import.meta.url), { recursive: true })) {
  if (!entry.endsWith(".ts")) continue;
  const file = new URL(`../src/generated/${entry}`, import.meta.url);
  const source = readFileSync(file, "utf8");
  const dotted = source.replaceAll('process.env["NODE_ENV"]', "process.env.NODE_ENV");
  if (dotted !== source) writeFileSync(file, dotted);
}

// The generated clients drop error messages from production builds, the app keeps them.
const messages = Object.fromEntries(readIdl("solend").errors.map((e) => [e.code, e.msg]));
writeFileSync(
  new URL("../src/generated/errorMessages.ts", import.meta.url),
  `// Written by scripts/generate-clients.mjs from the program interface.
export const PROGRAM_ERRORS: Readonly<Record<number, string>> = ${JSON.stringify(messages, null, 2)};
`,
);
