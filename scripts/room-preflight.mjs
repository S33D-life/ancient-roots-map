#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { posix as path } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const registryPath = "src/config/heartwoodRooms.ts";
const appPath = "src/App.tsx";
const routePath = "src/lib/routes.ts";
const hashPattern = /^[0-9a-f]{40}$/;
const pendingPattern = /\b(?:TODO|FIXME|comingSoon|coming soon|placeholder)\b/i;
const receiptFields = [
  "Room keys", "Inspected base", "Source paths", "Prior work and unavailable sources",
  "Preserve and reuse", "Integration gap and scope", "Focused acceptance tests",
];

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const splitPaths = (data) => data.split("\0").filter(Boolean);
const normalize = (value) => value.toLowerCase().trim().replace(/\s+/g, "-").replace(/\/$/, "");
const literal = (node) => node && ts.isStringLiteralLike(node) ? node.text : undefined;
const definitions = (ast) => [...nodes(ast)].filter(ts.isVariableDeclaration);
const parse = (file, text) => ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
const first = (node, test) => [...nodes(node)].find(test);

function* nodes(node) {
  if (node) {
    yield node;
    const children = [];
    node.forEachChild((child) => { children.push(child); });
    for (const child of children) yield* nodes(child);
  }
}

function property(object, name) {
  return object.properties.find((item) => ts.isPropertyAssignment(item) && item.name.getText() === name)?.initializer;
}

const isSourceFile = (file) => /\.[cm]?[jt]sx?$/.test(file);

function attribute(element, name) {
  const value = element.attributes.properties.find((item) => ts.isJsxAttribute(item) && item.name.getText() === name)?.initializer;
  return value && ts.isJsxExpression(value) ? value.expression : value;
}

function jsx(node) {
  return ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node);
}

function resolver(files, from, specifier) {
  const stem = specifier?.startsWith("@/") ? `src/${specifier.slice(2)}`
    : specifier?.startsWith(".") ? path.normalize(path.join(path.dirname(from), specifier)) : undefined;
  return stem && [stem, `${stem}.ts`, `${stem}.tsx`, `${stem}/index.ts`, `${stem}/index.tsx`].find((file) => files.has(file));
}

function imports(files, file, ast) {
  return [...nodes(ast)].flatMap((node) => {
    if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) {
      return [resolver(files, file, literal(node.moduleSpecifier))];
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      return [resolver(files, file, literal(node.arguments[0]))];
    }
    return [];
  }).filter(Boolean);
}

// Resolve the JSX dispatch already used by Heartwood. Keep wrappers as source
// evidence, and follow the components they render instead of inferring by name.
function componentFiles(files, dispatcher, ast, name, seen = new Set()) {
  if (!name || seen.has(name)) return [];
  seen.add(name);
  const declaration = ast.statements.find((item) => ts.isImportDeclaration(item) && item.importClause?.name?.text === name);
  if (declaration) return [resolver(files, dispatcher, literal(declaration.moduleSpecifier))].filter(Boolean);
  const variable = definitions(ast).find((item) => item.name.getText() === name);
  const imported = imports(files, dispatcher, variable?.initializer);
  if (imported.length) return imported;
  const wrapper = ast.statements.find((item) => ts.isFunctionDeclaration(item) && item.name?.text === name);
  return [...nodes(wrapper)].filter(jsx).flatMap((item) => componentFiles(files, dispatcher, ast, item.tagName.getText(), seen));
}

export function discover({ files, read }) {
  const registry = parse(registryPath, read(registryPath));
  const entries = definitions(registry).find((item) => item.name.getText() === "HEARTWOOD_ROOMS")?.initializer;
  if (!entries || !ts.isArrayLiteralExpression(entries) || !entries.elements.length
    || !entries.elements.every(ts.isObjectLiteralExpression)) throw new Error("Cannot resolve static HEARTWOOD_ROOMS entries.");

  const app = parse(appPath, read(appPath));
  const routes = [...nodes(app)].filter((node) => jsx(node) && node.tagName.getText() === "Route");
  const roomRouter = routes.find((node) => first(attribute(node, "element"), (item) => jsx(item) && item.tagName.getText() === "HeartwoodRoomPage"));
  const dispatcher = componentFiles(files, appPath, app, "HeartwoodRoomPage")[0];
  const routerPath = roomRouter && literal(attribute(roomRouter, "path"));
  if (!dispatcher || !routerPath) throw new Error("Cannot find the Heartwood route and dispatcher in App.tsx.");

  const dispatch = parse(dispatcher, read(dispatcher));
  const roomBranches = [...nodes(dispatch)].filter((node) =>
    ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
    && ts.isBinaryExpression(node.left) && node.left.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken
    && node.left.left.getText() === "resolvedRoom");
  const shared = [registryPath, dispatcher, ...componentFiles(files, dispatcher, dispatch, "HeartwoodRoomShell")];

  return entries.elements.map((entry) => {
    const fields = Object.fromEntries(["key", "label", "route", "stage", "access", "primaryAction"]
      .map((key) => [key, literal(property(entry, key))]));
    const { key, route } = fields;
    if (!key || !route) throw new Error("Heartwood registry entry has no literal key or route.");
    const aliases = property(entry, "aliases");
    const redirects = routes.filter((node) => {
      const redirect = first(attribute(node, "element"), (item) => jsx(item) && item.tagName.getText() === "Navigate");
      return redirect && literal(attribute(redirect, "to")) === route;
    }).map((node) => literal(attribute(node, "path"))).filter(Boolean);
    const branch = roomBranches.find((node) => literal(node.left.right) === key);
    const component = first(branch?.right, jsx)?.tagName.getText();
    const roots = componentFiles(files, dispatcher, dispatch, component);
    const dependencies = [...new Set(roots.flatMap((file) => imports(files, file, parse(file, read(file)))))];
    const roomFolder = key.replaceAll("-", "");
    const owned = [...new Set([...roots, ...[...files].filter((file) => file.startsWith("src/")
      && file.split("/").slice(1, -1).some((dir) => dir.toLowerCase().replaceAll("-", "") === roomFolder))])];
    return {
      ...fields, routerPath, dispatcher, component, roots, dependencies, owned, shared,
      aliases: [...new Set([...(aliases && ts.isArrayLiteralExpression(aliases) ? aliases.elements.map(literal) : []), ...redirects].filter(Boolean))],
    };
  });
}

export function matchesRoom(room, value) {
  const search = normalize(value);
  return [room.key, room.label, room.route, ...room.aliases].filter(Boolean).some((term) => normalize(term) === search);
}

function evidenceFor(room, files, read, openPrs, localBranches) {
  const relevant = new RegExp(`\\b(?:${[room.key.replaceAll("-", "[- ]?"), room.component, ...room.roots.map((file) => path.basename(file, path.extname(file)))].filter(Boolean).join("|")})\\b`, "i");
  const sourceFiles = [...new Set([...room.owned, ...room.dependencies])];
  const sourceNames = [...new Set(room.owned.filter(isSourceFile).map((file) => path.basename(file).replace(/\.tsx?$/, "")))];
  const tests = [];
  const docs = [];
  for (const file of files) {
    if (/^(?:src|e2e)\/.+\.(?:test|spec)\.[cm]?[jt]sx?$/.test(file)) {
      const content = read(file);
      if (relevant.test(file) || relevant.test(content) || sourceNames.some((name) => content.includes(`/${name}"`) || content.includes(`/${name}'`))) tests.push(file);
    } else if (/^(?:docs\/.*|PROJECT_MAP|CURRENT_TASKS)\.md$/.test(file) && relevant.test(read(file))) {
      docs.push(file);
    }
  }
  const unfinished = sourceFiles.filter((file) => isSourceFile(file) && !file.includes("/ui/"))
    .flatMap((file) => read(file).split("\n").flatMap((line, index) => pendingPattern.test(line) ? [`${file}:${index + 1}`] : []));
  const doorways = [...new Set(room.owned.filter(isSourceFile).flatMap((file) =>
    [...nodes(parse(file, read(file)))].flatMap((node) => {
      if (ts.isPropertyAccessExpression(node) && node.expression.getText() === "ROUTES") return [node.getText()];
      if (!ts.isJsxAttribute(node) || !["to", "href"].includes(node.name.getText())) return [];
      const target = literal(node.initializer);
      return target?.startsWith("/") && !target.startsWith("//") ? [target] : [];
    })))];
  return {
    tests, docs, unfinished, sourceFiles, doorways,
    localBranches: localBranches.filter((branch) => relevant.test(branch)),
    openPrs: openPrs.filter((pr) => relevant.test(`${pr.title} ${pr.headRefName}`) || pr.files?.some(({ path: changed }) => room.owned.includes(changed))),
  };
}

function treeReader(ref) {
  const files = new Set(splitPaths(git("ls-tree", "-r", "--name-only", "-z", ref)));
  const cache = new Map();
  const read = (file) => {
    if (!cache.has(file)) cache.set(file, git("show", `${ref}:${file}`));
    return cache.get(file);
  };
  return { files, read };
}

export function readReceipt(markdown = "") {
  const lines = (markdown ?? "").replace(/<!--[^]*?-->/g, "").split(/\r?\n/);
  const start = lines.findIndex((line) => /^## Room preflight(?:\s|$)/i.test(line));
  if (start < 0) return new Map();
  const end = lines.findIndex((line, i) => i > start && /^##\s/.test(line));
  const entries = new Map();
  for (const line of lines.slice(start + 1, end < 0 ? undefined : end)) {
    const field = /^- ([^:]+):\s*(.*)$/.exec(line);
    if (field) entries.set(field[1], entries.has(field[1]) ? "" : field[2].trim());
  }
  return entries;
}

export function validateReceipt(body, rooms, base, existingPaths) {
  const receipt = readReceipt(body);
  const errors = receiptFields.filter((field) => {
    const value = receipt.get(field)?.replaceAll("`", "").trim();
    return !value || /^(?:TBD|TODO|N\/A|pending|placeholder|none|[-—])\.?$/i.test(value);
  }).map((field) => `Fill in “${field}” in the Room preflight section.`);
  const keys = receipt.get("Room keys")?.match(/[a-z][a-z0-9-]*/g) ?? [];
  const missing = rooms.filter(({ key }) => !keys.includes(key)).map(({ key }) => key);
  if (missing.length) errors.push(`Receipt is missing affected room keys ${missing.join(", ")}.`);
  if (receipt.get("Inspected base")?.replaceAll("`", "") !== base) errors.push(`Inspected base must be ${base}.`);

  const paths = [...(receipt.get("Source paths") ?? "").matchAll(/`([^`]+)`/g)].map((match) => match[1]);
  if (!paths.length || paths.some((file) => !existingPaths.has(file))) errors.push("Use tracked repository-relative source paths in backticks. At least one must be present.");
  const missedEvidence = rooms.filter((room) => {
    const sources = room.roots.length ? room.roots : [room.dispatcher];
    return !sources.some((file) => paths.includes(file));
  }).map(({ key }) => key);
  if (missedEvidence.length) errors.push(`Cite existing implementation evidence for ${missedEvidence.join(", ")}.`);
  return errors;
}

export function affectedRooms(before, after, changes) {
  const rooms = new Map();
  for (const room of [...after, ...before]) {
    if (changes.some((file) => room.owned.includes(file) || room.shared.includes(file))) rooms.set(room.key, room);
  }
  // Find route and alias changes without sweeping in unrelated App routes.
  if (changes.includes(appPath) || changes.includes(routePath)) {
    for (const room of [...after, ...before]) {
      const previous = before.find(({ key }) => key === room.key);
      const next = after.find(({ key }) => key === room.key);
      const topology = (entry) => entry && [entry.route, entry.routerPath, entry.aliases, entry.dispatcher];
      if (JSON.stringify(topology(previous)) !== JSON.stringify(topology(next))) rooms.set(room.key, previous ?? room);
    }
  }
  return [...rooms.values()];
}

export function reviewedBase(parents, prHead) {
  const [base, head] = parents;
  if (parents.length !== 2 || !hashPattern.test(base) || !hashPattern.test(head) || head !== prHead) {
    throw new Error("Run validation on the GitHub pull_request merge checkout with fetch-depth 2.");
  }
  return base;
}

function reviewPullRequest(reportOnly) {
  const payload = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  const parents = git("rev-list", "--parents", "-n", "1", "HEAD").trim().split(" ").slice(1);
  const base = reviewedBase(parents, payload.pull_request?.head?.sha);
  // The event's base SHA can lag the current merge ref for an old PR.
  console.log(`Room preflight: checking against the merge checkout base ${base}.`);
  const baseline = treeReader(base);
  const merged = treeReader("HEAD");
  const changes = splitPaths(git("diff", "--name-only", "--no-renames", "-z", base, "HEAD"));
  const rooms = affectedRooms(discover(baseline), discover(merged), changes);
  if (!rooms.length) {
    console.log("Room preflight: no recognised Heartwood room changes. Non-room or shared-feature applicability remains a review decision.");
    return;
  }
  const errors = validateReceipt(payload.pull_request.body, rooms, base, new Set([...baseline.files, ...merged.files]));
  if (errors.length) {
    console.log("Room preflight review required.");
    for (const error of errors) console.log(`${reportOnly ? "::warning title=Room preflight::" : ""}${error}`);
    if (!reportOnly) process.exitCode = 1;
  } else {
    console.log("Room preflight receipt structure and source references verified. Review the claims and actual reuse separately.");
  }
}

function openPullRequests(offline) {
  if (offline) return { entries: [], note: "Skipped in offline mode." };
  try {
    const entries = JSON.parse(execFileSync("gh", ["pr", "list", "--repo", "S33D-life/ancient-roots-map", "--state", "open",
      "--limit", "50", "--json", "number,title,url,headRefName,files"], { encoding: "utf8", timeout: 10000, stdio: ["ignore", "pipe", "pipe"] }));
    return { entries, note: "Up to 50 open GitHub PRs. A match is a lead to inspect." };
  } catch {
    return { entries: [], note: "GitHub unavailable. Check the Active PR Board and remote PRs separately." };
  }
}

function showRoom(room, evidence) {
  console.log(`\n## ${room.label} (${room.key})\nRoute ${room.route} via ${room.routerPath}\nAliases ${room.aliases.join(", ") || "none found"}`);
  console.log(`Registry intent ${room.primaryAction} · ${room.stage} · access label ${room.access}\nDispatch ${room.dispatcher} → ${room.component ?? "unresolved"}`);
  const show = (name, values, limit = 12) => console.log(`${name}: ${values.slice(0, limit).join(", ") || "none found"}${values.length > limit ? ` (+${values.length - limit} more)` : ""}`);
  show("Room sources and direct dependencies", evidence.sourceFiles);
  show("Navigation references in room source", evidence.doorways);
  show("Test matches", evidence.tests);
  show("Source and planning references", evidence.docs);
  show("Unfinished-work markers to inspect", evidence.unfinished, 8);
  show("Open PR matches", evidence.openPrs.map(({ number, url, title }) => `#${number} ${title} (${url})`));
  show("Matching local branch tips", evidence.localBranches);
  if (room.roots.length) show("Recent source commits", git("log", "-4", "--format=%h %s", "HEAD", "--", ...room.roots).trim().split("\n").filter(Boolean), 4);
}

function main(args) {
  if (args[0] === "--check-pr" || args[0] === "--report-pr") return reviewPullRequest(args[0] === "--report-pr");
  const [selector] = args.filter((arg) => arg !== "--offline");
  if (!selector) throw new Error("Usage: npm run room:preflight -- <room key, label, route or --all> [--offline]");
  const base = git("rev-parse", "HEAD").trim();
  const tree = treeReader(base);
  const all = discover(tree);
  const rooms = selector === "--all" ? all : all.filter((room) => matchesRoom(room, selector));
  if (!rooms.length) throw new Error("Unknown Heartwood room. Use --all to list the registry rooms and evidence.");
  const prSearch = openPullRequests(args.includes("--offline"));
  const localBranches = git("for-each-ref", "--format=%(refname:short) %(objectname:short)", "refs/heads").trim().split("\n").filter(Boolean);
  console.log(`Inspecting committed source at ${base}. ${prSearch.note}\nReview the Compass, room record, Active PR Board, local worktrees and restricted handoffs separately. Confirm behaviour in the app when available.`);
  for (const room of rooms) showRoom(room, evidenceFor(room, tree.files, tree.read, prSearch.entries, localBranches));
  const quoted = (values) => [...new Set(values)].map((value) => "`" + value + "`").join(", ");
  const paths = [registryPath, appPath, routePath, ...rooms.flatMap((room) => [room.dispatcher, ...room.roots])];
  console.log(`\n### Copy into the existing PR receipt\n- Room keys: ${quoted(rooms.map((room) => room.key))}\n- Inspected base: ${quoted([base])}\n- Source paths: ${quoted(paths.filter((file) => tree.files.has(file)))}`);
  for (const field of receiptFields.slice(3)) console.log(`- ${field}:`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(`Room preflight: ${error.message}`);
    process.exitCode = 1;
  }
}
