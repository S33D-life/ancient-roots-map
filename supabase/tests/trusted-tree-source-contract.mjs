/**
 * Run from the repository root. Point PGLITE_MODULE at an isolated, pinned
 * @electric-sql/pglite entry module. No connection to Supabase is opened.
 */
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE).href);
const db = new PGlite();
const migration = async (prefix) => {
  const names = (await readdir("supabase/migrations")).filter(name => name.startsWith(prefix));
  assert.equal(names.length, 1, prefix);
  return readFile("supabase/migrations/" + names[0], "utf8");
};
const fixture = {
  owner: "11111111-1111-4111-8111-111111111111",
  author: "22222222-2222-4222-8222-222222222222",
  other: "33333333-3333-4333-8333-333333333333",
  curator: "44444444-4444-4444-8444-444444444444",
  publicTree: "55555555-5555-4555-8555-555555555555",
  privateTree: "66666666-6666-4666-8666-666666666666",
  missing: "77777777-7777-4777-8777-777777777777",
};
const { owner, author, other, curator, publicTree, privateTree, missing } = fixture;
const as = async (role, caller = "") => {
  await db.exec("RESET ROLE");
  await db.query("SELECT set_config('fixture.uid', $1, false)", [caller]);
  assert(["authenticated", "anon"].includes(role));
  await db.exec("SET ROLE " + role);
};
const submit = (tree, url, initialAuthor = author, status = "pending", reviewer = null) => db.query(
  "INSERT INTO public.tree_sources (tree_id, source_title, url, submitted_by, verification_status, verified_by) VALUES ($1, 'Fixture source', $2, $3, $4, $5) RETURNING id, url, submitted_by, verification_status, verified_by",
  [tree, url, initialAuthor, status, reviewer],
);
const visible = async (id) => (await db.query("SELECT id FROM public.tree_sources_public WHERE id = $1", [id])).rows.length;
const reject = (action, code) => assert.rejects(action, error => error.code === code);

try {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE SCHEMA auth;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('fixture.uid', true), '')::uuid
    $$;
    CREATE TYPE public.app_role AS ENUM ('curator');
    CREATE FUNCTION public.has_role(actor uuid, role public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$
      SELECT actor = '${curator}'::uuid AND role = 'curator'
    $$;
    CREATE TYPE public.tree_accessibility_tier AS ENUM ('public', 'private');
    CREATE TABLE public.trees (id uuid PRIMARY KEY, created_by uuid, accessibility_tier public.tree_accessibility_tier);
    CREATE TABLE public.tree_access_grants (tree_id uuid, user_id uuid);
    CREATE TABLE public.research_trees (id uuid PRIMARY KEY);
    CREATE TABLE public.tree_checkins (privacy text, user_id uuid);
  `);
  const parent = await migration("20261010184245_");
  await db.exec(parent.slice(parent.indexOf("CREATE FUNCTION public.can_read_tree_record"), parent.indexOf("-- Fail rather")));
  for (const prefix of ["20260225115857_", "20260225152938_", "20260227000520_"]) {
    await db.exec(await migration(prefix));
  }
  const view = await migration("20260301153323_");
  await db.exec(view.slice(0, view.indexOf("FROM public.tree_sources;") + "FROM public.tree_sources;".length));
  await db.exec(await migration("20260312170239_"));
  await db.exec(`
    GRANT SELECT ON public.tree_sources, public.tree_sources_public TO anon, authenticated;
    GRANT INSERT, UPDATE, DELETE ON public.tree_sources TO authenticated;
    INSERT INTO public.trees VALUES ('${publicTree}', '${owner}', 'public'), ('${privateTree}', '${owner}', 'private');
    INSERT INTO public.tree_access_grants VALUES ('${privateTree}', '${author}');
  `);

  const candidate = await migration("20261214203509_");
  const legacy = "https://example.com/legacy";
  await submit(publicTree, legacy);
  await submit(publicTree, legacy + "#section");
  await reject(() => db.exec(candidate), "23505");
  await db.exec("ROLLBACK");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.tree_sources")).rows[0].n, 2);
  assert.equal((await db.query("SELECT to_regclass('public.tree_sources_one_web_reference') AS idx")).rows[0].idx, null);
  await db.query("DELETE FROM public.tree_sources WHERE url = $1", [legacy + "#section"]);
  await db.exec(candidate);
  console.log("PASS legacy collision aborts the migration without changing historical records");

  await as("authenticated", author);
  const original = "https://EXAMPLE.com:443/specimen#field-notes";
  const record = (await submit(privateTree, original, other, "verified", other)).rows[0];
  assert.equal(record.url, original);
  assert.equal(record.submitted_by, author);
  assert.equal(record.verification_status, "pending");
  assert.equal(record.verified_by, null);
  await reject(() => submit(privateTree, "https://example.com/specimen#plate"), "23505");
  assert.equal((await submit(publicTree, original)).rows.length, 1);
  assert.equal(await visible(record.id), 1);
  assert.equal((await db.query("UPDATE public.tree_sources SET verification_status='verified' WHERE id=$1 RETURNING id", [record.id])).rows.length, 0);
  await reject(() => submit(missing, "https://example.com/missing"), "42501");
  await reject(() => submit(publicTree, "https://example.com/private?token=fictional"), "22023");
  await reject(() => submit(publicTree, "file:///fixture"), "22023");
  await reject(() => submit(publicTree, "https://example.com/#access_token=fixture"), "22023");
  await reject(() => submit(publicTree, "https://example.com/?X-Amz-Signature=fixture"), "22023");
  assert.equal((await submit(publicTree, "https://example.com/" + "樹".repeat(1400))).rows.length, 1);
  console.log("PASS authenticated authorship, pending receipt, unique normalised links, URL guard");

  await as("authenticated", other);
  assert.equal(await visible(record.id), 0);
  await reject(() => submit(privateTree, "https://example.com/other", other), "42501");
  await as("anon");
  assert.equal(await visible(record.id), 0);
  await reject(() => submit(publicTree, "https://example.com/anonymous"), "42501");

  await as("authenticated", curator);
  assert.equal(await visible(record.id), 1);
  const reviewed = (await db.query(
    "UPDATE public.tree_sources SET verification_status='verified' WHERE id=$1 RETURNING verified_by, verified_at",
    [record.id],
  )).rows[0];
  assert.equal(reviewed.verified_by, curator);
  assert(reviewed.verified_at);
  await reject(() => db.query("UPDATE public.tree_sources SET url=$2 WHERE id=$1", [record.id, "https://example.com/another"]), "22023");
  await reject(() => db.query("UPDATE public.tree_sources SET verification_status='rejected' WHERE id=$1", [record.id]), "22023");
  await db.exec("RESET ROLE");
  await db.query("DELETE FROM public.tree_access_grants WHERE tree_id=$1 AND user_id=$2", [privateTree, author]);
  await as("authenticated", author);
  assert.equal(await visible(record.id), 0);
  await reject(() => submit(privateTree, "https://example.com/after-revocation"), "42501");
  await as("authenticated", other);
  assert.equal(await visible(record.id), 0);
  console.log("PASS curator-only transitions and live parent access revocation through the invoker view");
} catch (error) {
  console.error(error.code ?? "assertion", error.message);
  process.exitCode = 1;
} finally {
  await db.close();
}
