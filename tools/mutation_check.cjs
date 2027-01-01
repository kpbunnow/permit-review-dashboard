// Do the tests notice a wrong rule? (development only; never in CI)
//
//   node tools/mutation_check.cjs [ID...]
//
// Each entry below makes one deliberate mistake in a copy of the repository in a
// temporary folder, builds the page there and runs only the tests named for it.
// The entries are checked first (`problems`), and the tests must pass with no
// mistake. Then each mistake is one of (`verdict`):
//   detected        a named test ran and failed; the first one is named
//   SURVIVED        every test ran and passed: the behaviour is not tested, or the
//                   mistake changes nothing anyone can see (say so at the entry)
//   INVALID         the mistake is no longer a program, or changes nothing in the file
//   NO COVERAGE     a named test file ran no test
//   INFRASTRUCTURE  the tests could not be run; that is no proof of anything
// Only "detected" for every mistake ends well (exit code 0); entries or ids that
// are wrong end with 2 before anything runs. The repository is never changed.
'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), {execFile} = require('node:child_process');
const root = path.join(__dirname, '..');
// [id, file, the right text (once in the file), the mistake, tests: js names or python files]
const ISS = ['issuance-cases', 'issuance'], CO = ['co-cases', 'certificates'], MAIL = ['contact-cases', 'contact-returns', 'dashboard'], SEEN = ['last-check', 'action-changes'];
const MUTANTS = [
  ['issuance-balance', '59-issuance.js', 'else if (e.balance > 0) out.push({kind: "applicant"', 'else if (e.balance > 100) out.push({kind: "applicant"', ISS],
  ['issuance-credit', '59-issuance.js', 'else if (e.balance < 0) out.push', 'else if (e.balance < -1000) out.push', ISS],
  ['issuance-missing-balance', '59-issuance.js', 'if (e.balance === null) out.push', 'if (false) out.push', ISS],
  ['issuance-new-fee', '59-issuance.js', 'else if (e.feeNew > 0) out.push', 'else if (e.feeNew > 1) out.push', ISS],
  ['issuance-hold', '59-issuance.js', 'else if (e.holds > 0) out.push', 'else if (e.holds > 1) out.push', ISS],
  ['issuance-open-task', '59-issuance.js', 'else if (e.otherOpenCount > 0) out.push', 'else if (e.otherOpenCount > 1) out.push', ISS],
  ['issuance-professional', '59-issuance.js', 'return e.professionals ? [] : [{kind: "professional"', 'return true ? [] : [{kind: "professional"', ISS],
  ['issuance-building', '59-issuance.js', 'if (waits.length) out.push({kind: "building"', 'if (waits.length > 1) out.push({kind: "building"', ISS],
  ['issuance-building-count', '59-issuance.js', 'e.buildingCount < all.length)', 'e.buildingCount < 0)', ISS],
  ['intake-stays', '59e-intake.js', '(t.building === "waits" || t.building === "issued")', '(t.building === "waits")', ['intake-cases', 'intake']],
  ['intake-open-task', '59e-intake.js', 't.recordStatus) && t.otherOpenCount === 0 &&', 't.recordStatus) &&', ['intake-cases', 'intake']],
  ['review-unknown-status', '20-helpers.js', '  return [CAT_OTHER, null];\n}\n\n// Less than half a cent', '  return [CAT_IN_LINE, null];\n}\n\n// Less than half a cent', ['review-cases', 'dashboard']],
  ['review-holiday', '20-helpers.js', 'weekdaysBetween(date, today) - holidaysBetween(date, today)', 'weekdaysBetween(date, today)', ['dates', 'review-cases']],
  ['certificate-fee-paid', '59i-certificates.js', 'if (!t.fee.paid) open.push', 'if (false) open.push', CO],
  ['certificate-final', '59i-certificates.js', 'if (!certificateFinalApproved(t.final.result)) open.push', 'if (!t.final.result) open.push', CO],
  ['certificate-fire', '59i-certificates.js', 'else if (!t.fire.approved) open.push', 'else if (false) open.push', CO],
  ['certificate-trade-final', '59i-certificates.js', '} else if (!certificateFinalApproved(l.final)) {', '} else if (!l.final) {', CO],
  ['certificate-unreadable', '59i-certificates.js', '    open.push("Verify incomplete related records");\n', '', CO],
  ['certificate-not-current', '59i-certificates.js', 'if (current === false) open.push', 'if (false) open.push', CO],
  ['certificate-settled-first', '59i-certificates.js', 'if (!open.length && wordListed(CONFIG.CO.SETTLED', 'if (wordListed(CONFIG.CO.SETTLED', CO],
  ['issued-year', '59a-issued.js', 'if (days <= CONFIG.ISSUED.YEAR_DAYS)', 'if (days < CONFIG.ISSUED.YEAR_DAYS)', ['issued', 'issued-cases', 'dashboard']],
  ['mail-parameter', '72-contacts.js', 'return encodeURIComponent(a).replace(/%40/g, "@");', 'return a;', MAIL],
  ['mail-unusable', '72-contacts.js', 'if (!usableEmail(addr)) return;', 'if (!addr) return;', MAIL],
  ['mail-two-people', '72-contacts.js', 'if (list.length > 1 || (address && address !== list[0].toLowerCase())) return -1;', 'if (list.length > 1) return -1;', MAIL.concat('intelligence')],
  ['mail-conflict', '72-contacts.js', 'if (identityConflict(p) || p.iss_conflict) return "Sources disagree";', '', MAIL],
  ['personal-old-report', '65-work-center.js', 'return !bad.length;', 'return true;', ['personal-work']],
  ['personal-assignee', '83-intelligence.js', 'owner && from !== report ? [from]', 'false ? [from]', ['personal-work']],
  ['personal-none-open', '65-work-center.js', 'else if (open.length && !unsure)', 'else if (tasks.length && !unsure)', ['personal-work']],
  ['personal-letter', '83-intelligence.js', 'id === "main" && p.from_task_list', 'false', ['personal-work']],
  ['seen-gone', '85-action-changes.js', 'if (is[id] === undefined && !present.has(id) && !listed(id, v.id)) add(', 'if (false) add(', SEEN],
  ['seen-other-list', '85-action-changes.js', 'if (is[id] === undefined && !present.has(id) &&', 'if (is[id] === undefined &&', SEEN],
  ['seen-older-data', '85-action-changes.js', 'if (visitOlder(before, now)) return', 'if (false) return', SEEN],
  ['seen-two-starts', '85-action-changes.js', '      if (!same) out.push(c);\n', '      if (!same && !out.length) out.push(c);\n', SEEN],
  ['sql-new-fee', 'report_scripts.py', "SUM(CASE WHEN f.GF_ITEM_STATUS_FLAG = 'NEW' THEN 1 ELSE 0 END) AS FEE_NEW,", "SUM(CASE WHEN f.GF_ITEM_STATUS_FLAG = 'INVOICED' THEN 1 ELSE 0 END) AS FEE_NEW,", ['test_issuance_cases.py']],
  ['sql-co-fee', 'report_scripts.py', "_CO_INVOICED = _co_fee(\"F.GF_ITEM_STATUS_FLAG = 'INVOICED' AND ISNULL(F.GF_FEE, 0) >= 0", "_CO_INVOICED = _co_fee(\"F.GF_ITEM_STATUS_FLAG <> 'CREDITED' AND ISNULL(F.GF_FEE, 0) >= 0", ['test_co_cases.py']],
];

function copy(to){
  for (const n of ['src', 'tools', 'tests', 'docs']) fs.cpSync(path.join(root, n), path.join(to, n), {recursive: true, filter: f => !/__pycache__|node_modules|docs.(archive|manual)/.test(f)});
  for (const n of fs.readdirSync(root)) if (/\.(py|pyw|html|ini|md)$/.test(n)) fs.copyFileSync(path.join(root, n), path.join(to, n));
}
const sourceOf = file => file.endsWith('.js') ? 'src/js/' + file : file;
const testOf = t => t.endsWith('.py') ? 'tests/' + t : 'tests/js/' + t + '.test.js';

// Everything wrong with the entries, before any is run. Pure apart from reading.
function problems(mutants, ids, at = root){
  const out = [], known = mutants.map(m => m[0]), file = n => path.join(at, n);
  known.filter((id, i) => known.indexOf(id) !== i).forEach(id => out.push(id + ': the id is used twice'));
  (ids || []).filter(id => !known.includes(id)).forEach(id => out.push(id + ': no such mistake. Known: ' + known.join(', ')));
  if (!mutants.length) out.push('no mistakes to make');
  for (const [id, name, right, wrong, tests] of mutants) {
    if (!fs.existsSync(file(sourceOf(name)))) out.push(id + ': ' + sourceOf(name) + ' is missing');
    else {
      const n = right ? fs.readFileSync(file(sourceOf(name)), 'utf8').split(right).length - 1 : 0;
      if (n !== 1) out.push(id + ': the right text is in ' + sourceOf(name) + ' ' + n + ' times, not once');
    }
    if (right === wrong) out.push(id + ': the mistake is the same as the right text');
    if (!Array.isArray(tests) || !tests.length) out.push(id + ': no tests are named');
    else for (const t of tests) if (!fs.existsSync(file(testOf(t)))) out.push(id + ': ' + testOf(t) + ' is missing');
  }
  return out;
}

// What one test file's run says. r: {code, signal, error, out}. Pure.
function verdict(r, py){
  const first = (re, text) => (re.exec(text) || [])[1];
  if (r.error || r.signal) return ['INFRASTRUCTURE', r.error || 'stopped by ' + r.signal];
  const ran = Number(first(py ? /^Ran (\d+) tests?/m : /^# tests (\d+)$/m, r.out) || 0);
  // A program that does not load fails every test and proves nothing.
  if (/\b(SyntaxError|IndentationError)\b/.test(r.out) && r.code) return ['INVALID', 'the program does not load: ' + (first(/^.*?((?:Syntax|Indentation)Error.*)$/m, r.out) || '')];
  if (py ? /\((?:unittest\.loader\._FailedTest|setUpClass|setUpModule)|^ERROR: (?:setUpClass|setUpModule)/m.test(r.out) : /^not ok \d+ - \S+\.test\.js$/m.test(r.out)) return ['INFRASTRUCTURE', 'the test file did not load'];
  if (!ran) return r.code && !(py && r.code === 5) ? ['INFRASTRUCTURE', 'ended with ' + r.code + ' and ran no test'] : ['NO COVERAGE', 'no test ran'];
  if (!r.code) return ['passed', ran + ' tests'];
  const failed = first(py ? /^(?:FAIL|ERROR): (.*)$/m : /^not ok \d+ - (.*)$/m, r.out);
  return failed ? ['detected', failed] : ['INFRASTRUCTURE', 'ended with ' + r.code + ' and named no test'];
}

const python = process.env.PYTHON || 'python', env = Object.assign({}, process.env, {NODE_OPTIONS: ''});
const sh = (cmd, args, cwd) => new Promise(ok => execFile(cmd, args, {cwd, env, maxBuffer: 1 << 28, timeout: 300e3}, (e, out, err) =>
  ok({code: e ? typeof e.code === 'number' ? e.code : 1 : 0, signal: e && e.signal, error: e && typeof e.code === 'string' ? e.code : '', out: out + err})));

async function one([id, file, right, wrong, tests]){       // right === wrong: no mistake, the control
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mutant-'));
  try {
    copy(dir);
    const at = path.join(dir, sourceOf(file)), text = fs.readFileSync(at, 'utf8');
    fs.writeFileSync(at, text.replace(right, () => wrong));
    if (file.endsWith('.js')) {
      const built = await sh(python, ['tools/build_dashboard.py'], dir);
      if (built.code) return [id, 'INFRASTRUCTURE', 'the page was not built'];
      const script = await sh(process.execPath, ['tools/check_inline_js.js'], dir);
      if (script.code) return [id, 'INVALID', 'the page is no longer a program'];
    }
    for (const t of tests) {
      const py = t.endsWith('.py'), name = testOf(t);
      const r = py ? await sh(python, ['-m', 'unittest', name], dir) : await sh(process.execPath, ['--test', '--test-reporter=tap', name], dir);
      const [what, why] = verdict(r, py);
      if (what !== 'passed') return [id, what, t + ': ' + why];
    }
    return [id, 'SURVIVED', tests.join(', ')];
  } catch (e) {
    return [id, 'INFRASTRUCTURE', String(e.message).split('\n')[0]];
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
}
const KINDS = ['detected', 'SURVIVED', 'INVALID', 'NO COVERAGE', 'INFRASTRUCTURE'];
const exitCode = (results, asked) => results.length === asked && asked > 0 && results.every(r => r[1] === 'detected') ? 0 : 1;

async function main(){
  const only = process.argv.slice(2), wrong = problems(MUTANTS, only);
  if (wrong.length) { console.error('Nothing was run. Correct first:\n' + wrong.join('\n')); process.exitCode = 2; return; }
  const todo = MUTANTS.filter(m => !only.length || only.includes(m[0])), results = [];
  // First with no mistake: a test that already fails would detect anything.
  const control = await one(['control', '59-issuance.js', 'function issuanceReasons(e){', 'function issuanceReasons(e){', Array.from(new Set(todo.flatMap(m => m[4])))]);
  if (control[1] !== 'SURVIVED') throw Error('These tests do not pass without any mistake (' + control[1] + '). ' + control[2]);
  const queue = todo.slice();
  await Promise.all(Array.from({length: Math.min(4, os.cpus().length)}, async () => { while (queue.length) { const r = await one(queue.shift()); results.push(r); console.log(r.join(' | ')); } }));
  console.log(results.length + ' mistakes: ' + KINDS.map(k => results.filter(r => r[1] === k).length + ' ' + k.toLowerCase()).join(', '));
  process.exitCode = exitCode(results, todo.length);
}
if (require.main === module) main().catch(e => { console.error(e); process.exitCode = 1; });
module.exports = {MUTANTS, one, problems, verdict, exitCode};
