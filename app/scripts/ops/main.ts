// `pnpm ops`: runs the operator's commands for a person at a terminal.
import { runCli } from "./cli.ts";
import { askAtTerminal } from "./guard.ts";

const code = await runCli(process.argv.slice(2), {
  // `pnpm --dir app` moves into app/, while paths are typed from where the command runs.
  cwd: process.env.INIT_CWD ?? process.cwd(),
  log: console.log,
  error: console.error,
  confirm: askAtTerminal,
});
if (code !== 0) process.exit(code);
