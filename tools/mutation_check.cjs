// Do the tests notice a wrong rule? (development only; never in CI)
//
//   node tools/mutation_check.cjs [ID...]
//
// Each entry below makes one deliberate mistake in a copy of the repository in a
// temporary folder, builds the page there and runs only the tests named for it.
// "detected" names the first test that failed; "SURVIVED" means none did, so a
// behaviour is not tested (or the mistake changes nothing anyone can see: say so
// at the entry). The repository itself is never changed.
'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), {execFile, execFileSync} = require('node:child_process');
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
  ['certificate-settled-first', '59i-certificates.js', 'if (!open.length && certificateListed(CONFIG.CO.SETTLED', 'if (certificateListed(CONFIG.CO.SETTLED', CO],
  ['issued-year', '59a-issued.js', 'if (days <= CONFIG.ISSUED.YEAR_DAYS)', 'if (days < CONFIG.ISSUED.YEAR_DAYS)', ['issued-summary', 'issued', 'dashboard', 'issued-rows']],
  ['mail-parameter', '72-contacts.js', 'return encodeURIComponent(a).replace(/%40/g, "@");', 'return a;', MAIL],
  ['mail-unusable', '72-contacts.js', 'if (!usableEmail(addr)) return;', 'if (!addr) return;', MAIL],
  ['mail-two-people', '72-contacts.js', 'if (list.length > 1 || (address && address !== list[0].toLowerCase())) return -1;', 'if (list.length > 1) return -1;', MAIL.concat('intelligence', 'email-wording')],
  ['mail-conflict', '72-contacts.js', 'if (identityConflict(p) || p.iss_conflict) return "Sources disagree";', '', MAIL.concat('email-wording')],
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
const python = process.env.PYTHON || 'python', env = Object.assign({}, process.env, {NODE_OPTIONS: ''});
const sh = (cmd, args, cwd) => new Promise(ok => execFile(cmd, args, {cwd, env, maxBuffer: 1 << 28}, (e, out, err) => ok({code: e ? e.code || 1 : 0, out: out + err})));

async function one([id, file, right, wrong, tests]){       // right === wrong: no mistake, the control
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mutant-'));
  try {
    copy(dir);
    const at = path.join(dir, file.endsWith('.js') ? 'src/js/' + file : file), text = fs.readFileSync(at, 'utf8');
    if (text.split(right).length !== 2) return [id, 'invalid: the right text is in the file ' + (text.split(right).length - 1) + ' times'];
    fs.writeFileSync(at, text.replace(right, () => wrong));
    if (file.endsWith('.js')) execFileSync(python, ['tools/build_dashboard.py'], {cwd: dir, env});
    for (const t of tests) {
      const py = t.endsWith('.py'), name = py ? 'tests/' + t : 'tests/js/' + t + '.test.js';
      if (!fs.existsSync(path.join(dir, name))) continue;
      const r = py ? await sh(python, ['-m', 'unittest', name], dir) : await sh(process.execPath, ['--test', '--test-reporter=tap', name], dir);
      const m = r.code && (py ? /^(?:FAIL|ERROR): (.*)$/m : /^not ok \d+ - (.*)$/m).exec(r.out);
      if (r.code) return [id, 'detected', t + ': ' + (m ? m[1] : 'ended with an error')];
    }
    return [id, 'SURVIVED', tests.join(', ')];
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
}

async function main(){
  const only = process.argv.slice(2), todo = MUTANTS.filter(m => !only.length || only.includes(m[0])), results = [];
  // First with no mistake: a test that already fails would detect anything.
  const control = await one(['control', '59-issuance.js', 'function issuanceReasons(e){', 'function issuanceReasons(e){', Array.from(new Set(todo.flatMap(m => m[4])))]);
  if (control[1] !== 'SURVIVED') throw Error('These tests fail without any mistake. ' + control[2]);
  const queue = todo.slice();
  await Promise.all(Array.from({length: Math.min(4, os.cpus().length)}, async () => { while (queue.length) { const r = await one(queue.shift()); results.push(r); console.log(r.join(' | ')); } }));
  const count = k => results.filter(r => r[1].startsWith(k)).length;
  results.sort((a, b) => a[0] < b[0] ? -1 : 1);
  console.log(results.length + ' mistakes: ' + count('detected') + ' detected, ' + count('SURVIVED') + ' survived, ' + count('invalid') + ' invalid');
  if (count('detected') !== results.length) process.exitCode = 1;
}
if (require.main === module) main().catch(e => { console.error(e); process.exitCode = 1; });
module.exports = {MUTANTS, one};
