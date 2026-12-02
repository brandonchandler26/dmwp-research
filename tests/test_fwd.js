// Node check of the forward P/E / EPS growth / PEG math: node tests/test_fwd.js
const fs = require('fs'); const src = fs.readFileSync(__dirname + '/../src/research.js', 'utf8');
const a = src.indexOf('function fwdEPS('), b = src.indexOf('/* estimates come in the reporting currency');
eval('global.fwdEPS = ' + src.slice(a, b).trim());
let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) bad++; };
const near = (x, y) => Math.abs(x - y) < 1e-9;
const est = [{ date: '2026-12-31', epsAvg: 10, numAnalystsEps: 20 }, { date: '2027-12-31', epsAvg: 12 }, { date: '2025-12-31', epsAvg: 8 }];
const earn = [{ date: '2026-10-30', epsActual: 2.5 }, { date: '2026-07-30', epsActual: 2.4 }, { date: '2026-04-30', epsActual: 2.3 }, { date: '2026-01-30', epsActual: 2.3 }, { date: '2025-10-30', epsActual: 9 }, { date: '2027-01-30', epsActual: null }];
// mid-year: half of FY1 left -> half FY1, half FY2
let F = fwdEPS(est, earn, 110, '2026-07-02');
ok(F && Math.abs(F.w - 0.5) < 0.01, 'weight on FY1 ~0.5 at mid-year: ' + F.w.toFixed(3));
// day before FY1 ends: almost all FY2... check exact value at a known point
F = fwdEPS(est, earn, 110, '2026-12-01');
const w = 30 / 365, ntm = w * 10 + (1 - w) * 12;
ok(near(F.ntm, ntm), 'NTM EPS blend Dec 1: ' + F.ntm.toFixed(4));
ok(near(F.pe, 110 / ntm), 'Fwd P/E = price / NTM EPS: ' + F.pe.toFixed(2));
const ltm = w * 8 + (1 - w) * 10;
ok(near(F.ltm, ltm) && F.ltmSrc === 'consensus', 'LTM = same blend one year back (FY0/FY1): ' + F.ltm.toFixed(4));
ok(near(F.g, ntm / ltm - 1), 'growth NTM vs LTM: ' + (F.g * 100).toFixed(2) + '%');
F = fwdEPS(est.slice(0, 2), earn, 110, '2026-12-01');
ok(near(F.ltm, 9.5) && F.ltmSrc === 'reported', 'no FY0 -> last 4 reported quarters (skips unreported/null): ' + F.ltm);
ok(near(F.peg, F.pe / (F.g * 100)), 'PEG = P/E / growth%: ' + F.peg.toFixed(2));
ok(F.n === 20 && F.fy1 === '2026-12-31' && F.blended, 'analyst count and FY1 label');
// negative growth -> no PEG; negative NTM -> no P/E
F = fwdEPS([{ date: '2025-12-31', epsAvg: 6 }, { date: '2026-12-31', epsAvg: 5 }, { date: '2027-12-31', epsAvg: 5 }], earn, 100, '2026-12-01');
ok(F.g < 0 && F.peg === null, 'PEG n/m when growth negative');
F = fwdEPS([{ date: '2026-12-31', epsAvg: -1 }, { date: '2027-12-31', epsAvg: -0.5 }], earn, 100, '2026-12-01');
ok(F.pe === null && F.peg === null, 'P/E n/m when NTM EPS negative');
// only one future year -> FY1 alone; fewer than 4 quarters -> no growth
F = fwdEPS([{ date: '2027-06-30', epsAvg: 4 }], earn.slice(0, 2), 80, '2026-12-01');
ok(F.ntm === 4 && !F.blended && F.g === null, 'single estimate year, no FY0, short earnings history');
ok(fwdEPS([], earn, 100, '2026-12-01') === null && fwdEPS(est, earn, null, '2026-12-01').pe === null, 'no estimates / no price');
process.exitCode = bad ? 1 : 0;
