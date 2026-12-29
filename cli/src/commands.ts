// Every command but `zstack-cli plan`, declared with effect/cli: names, flags, `--help` and usage errors come
// from this tree, and each handler loads its own code. cli.ts sends `plan` elsewhere before this file
// loads (R4 latency budget), and `check formal` too: the plan guard reads its options with the same parser.

import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Argument from 'effect/cli/Argument'
import * as CliConfig from 'effect/cli/CliConfig'
import * as CliError from 'effect/cli/CliError'
import * as CliOutput from 'effect/cli/CliOutput'
import * as Command from 'effect/cli/Command'
import * as Flag from 'effect/cli/Flag'
import * as GlobalFlag from 'effect/cli/GlobalFlag'
import * as help from './help'
import { SLUG_RE } from './plan/select'

const version = process.env.ZHRN_VERSION ?? '0.0.0-dev'

let code = 0
/** Runs a command's own code and keeps its exit code. */
const exits = (run: () => Promise<number>) => Effect.promise(async () => void (code = await run()))

/** A flag that never takes the next argument as its value: `--fix 1` leaves 1 alone. */
const on = (name: string, description: string) =>
  Flag.Boolean(name).pipe(Flag.withOptionalValue('true'), Flag.withoutNegation, Flag.withDefault(false), Flag.withDescription(description))
const text = (name: string, metavar: string, description: string) => Flag.String(name).pipe(Flag.withMetavar(metavar), Flag.withDescription(description))
const root = text('root', 'DIR', 'the repository (default: the one around the current directory)').pipe(Flag.optional, Flag.map(Option.getOrUndefined))
const refuseUsage = (message: string) => new CliError.ValidationError({ message })

const install = Command.make('install', { root }, (a) => exits(async () => (await import('./installer/commands')).install(a.root, version))).pipe(
  Command.withDescription('write the harness files into a repository'),
)
const update = Command.make(
  'update',
  { root, check: on('check', 'report drift and change nothing'), all: on('all', 'with --check: every registered repository'), force: on('force', 'overwrite local edits') },
  (a) => exits(async () => (await import('./installer/commands')).update(a, version)),
).pipe(
  Command.withDescription('bring the harness files of a repository up to date'),
  Command.validate((a) =>
    a.force && a.check ? Effect.fail(refuseUsage('--force cannot be combined with --check')) : a.all && !a.check ? Effect.fail(refuseUsage('--all requires --check')) : Effect.void,
  ),
)
const uninstall = Command.make('uninstall', { root }, (a) => exits(async () => (await import('./installer/commands')).uninstall(a.root, version))).pipe(
  Command.withDescription('remove the harness files from a repository'),
)

const risk = Command.make('risk', { base: Argument.String('base'), head: Argument.String('head') }, (a) =>
  exits(async () => (await import('./check/risk')).runRisk(a.base, a.head)),
).pipe(Command.withDescription(help.RISK), Command.withShortDescription('print the mechanical risk facts of <base>...<head> as JSON'))

const panel = Command.make(
  'panel',
  {
    base: text('base', 'SHA', 'the base every report must name'),
    head: text('head', 'SHA', 'the head every report must name'),
    diffHash: text('diff-hash', 'HASH', 'the diff hash every report must name').pipe(Flag.optional, Flag.map(Option.getOrUndefined)),
    budget: text('budget', 'TOKENS', 'the most tokens all reports together may have used').pipe(
      Flag.filter((n) => /^\d+$/.test(n), () => 'a whole number'),
      Flag.map(BigInt),
    ),
    reports: Argument.String('report').pipe(Argument.atLeast(1)),
  },
  ({ reports, ...opts }) => exits(async () => (await import('./check/panel')).runPanel(reports, opts)),
).pipe(Command.withDescription(help.PANEL), Command.withShortDescription('merge reviewer reports into one verdict'))

const proof = Command.make(
  'proof',
  {
    timeout: text('timeout', 'SECONDS', 'limit per command; 0 disables it').pipe(
      Flag.withAlias('t'),
      Flag.withDefault('300'),
      Flag.filter((n) => /^\d+(\.\d+)?$/.test(n), () => 'a plain number of seconds, such as 5 or 2.5'),
      Flag.map(Number),
    ),
    commands: Argument.String('command').pipe(Argument.atLeast(1)),
  },
  (a) => exits(async () => (await import('./check/proof')).runProof(a.commands, a.timeout)),
).pipe(Command.withDescription(help.PROOF), Command.withShortDescription('run each proof command via sh -c'))

const formal = Command.make('formal').pipe(Command.withDescription('run one checker, classify its outcome; see `zstack-cli check formal --help`'))

const worktree = Command.make(
  'worktree',
  { sha: Argument.String('sha').pipe(Argument.optional), remove: text('remove', 'PATH', 'remove the worktree at PATH').pipe(Flag.optional) },
  (a) =>
    exits(async () => {
      const { create, remove } = await import('./check/worktree')
      return Option.isSome(a.sha) ? create(a.sha.value) : remove(Option.getOrThrow(a.remove))
    }),
).pipe(
  Command.withDescription(help.WORKTREE),
  Command.withShortDescription('create or remove a read-only verify worktree'),
  Command.validate((a) => (Option.isSome(a.sha) === Option.isSome(a.remove) ? Effect.fail(refuseUsage('give either <sha> or --remove PATH')) : Effect.void)),
)

const scan = Command.make('scan', {}, () => exits(async () => (await import('./git/scan')).runScan())).pipe(
  Command.withDescription(help.SCAN),
  Command.withShortDescription('scan the staged files for secrets and risky filenames'),
)
const group = Command.make('group', {}, () => exits(async () => (await import('./git/group')).runGroup())).pipe(
  Command.withDescription('group the staged files into commit kinds (deps, config, test, docs, code)'),
)

const state = Command.make('state', { prs: Argument.String('PR').pipe(Argument.atLeast(1)) }, (a) => exits(async () => (await import('./pr/state')).runPrState(a.prs))).pipe(
  Command.withDescription(help.STATE),
  Command.withShortDescription('one tab-separated row per pull request'),
)
const mayMerge = Command.make(
  'may-merge',
  {
    pr: Argument.String('PR').pipe(Argument.filter((n) => /^[1-9]\d*$/.test(n), () => 'a pull request number')),
    plan: text('plan', 'SLUG', 'the plan the pull request belongs to').pipe(Flag.filter((s) => SLUG_RE.test(s), () => 'a plan slug')),
    fix: on('fix', 'the PR of a fix a run needed: only the verdict and green CI count'),
  },
  (a) => exits(async () => (await import('./pr/may-merge')).runMayMerge(a.pr, a.plan, a.fix)),
).pipe(Command.withDescription(help.MAY_MERGE), Command.withShortDescription("may an agent merge it without the owner's label?"))

const detect = Command.make('detect', { json: on('json', 'print JSON') }, (a) => exits(async () => (await import('./runtime/cli')).runDetect(a.json))).pipe(
  Command.withDescription(help.DETECT),
  Command.withShortDescription("name this session's agent host and terminal"),
)

const zstackCli = Command.make('zstack-cli').pipe(
  Command.withSubcommands([
    install,
    update,
    uninstall,
    Command.make('plan').pipe(Command.withDescription('run the plan state machine; see `zstack-cli plan --help`')),
    Command.make('check').pipe(Command.withDescription("run the check stage's mechanical steps"), Command.withSubcommands([risk, panel, proof, formal, worktree])),
    Command.make('git').pipe(Command.withDescription('scan and group the staged files'), Command.withSubcommands([scan, group])),
    Command.make('pr').pipe(Command.withDescription('read the state of pull requests'), Command.withSubcommands([state, mayMerge])),
    Command.make('runtime').pipe(Command.withDescription("name this session's agent host and terminal"), Command.withSubcommands([detect])),
  ]),
)

/** How many words of the command line are not the help flag. */
let words = 0
const format = CliOutput.defaultFormatter({ colors: false })
/** Asked-for help and the version go to stdout; a usage error goes to stderr, without the whole help. */
const presenter: CliOutput.Presenter = {
  present: (event) =>
    Effect.sync(() => {
      if (event._tag === 'Version') process.stdout.write(`zstack-cli version ${event.version}\n`)
      else if (event._tag === 'InvalidInvocation') {
        const errors = event.errors.map((error) => `error: ${error.message}\n`).join('')
        process.stderr.write(`${errors}usage: ${event.helpDoc.usage}\nsee \`${event.commandPath.join(' ')} --help\`\n`)
      } else {
        if (event.commandPath.length - 1 !== words) code = 2
        ;(event.reason === 'Requested' ? process.stdout : process.stderr).write(`${format.formatHelpDoc({ ...event.helpDoc, description: event.helpDoc.description.replace(/\n(?=.)/g, '\n  ') })}\n`)
      }
    }),
}

/** `zstack-cli <argv>`; resolves the exit code, 2 for a usage error. */
export function runCommands(argv: string[]): Promise<number> {
  // A flag that prints instead of running must not make a check look passed: the version is printed
  // for `zstack-cli -v` alone, and help asked for beside real arguments exits 2.
  const builtIns = argv.length === 1 ? [GlobalFlag.Help, GlobalFlag.Version] : [GlobalFlag.Help]
  words = argv.filter((arg) => arg !== '-h' && arg !== '--help').length
  const run = Command.runWith(zstackCli, { version })(argv).pipe(
    Effect.match({ onSuccess: () => code, onFailure: () => 2 }),
    Effect.provideService(CliOutput.Presenter, presenter),
    Effect.provideService(CliConfig.CliConfig, { builtIns }),
  )
  // The type also asks for a terminal, a file system and a process spawner, for prompts and file flags.
  // No command here has one, and loading those services costs 10 ms a call.
  return Effect.runPromise(run as Effect.Effect<number>)
}
