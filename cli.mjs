#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const MAX_BYTES = 50 * 1024 * 1024;

function parseCents(raw) {
  const s = String(raw ?? "").trim().replace(/,/g, "");
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const neg = s.startsWith("-");
  const clean = s.replace(/^[+-]/, "");
  const [wholePart, fracPart = ""] = clean.split(".");
  if (fracPart.length > 4) return null;
  const padded = (fracPart + "00").slice(0, 2);
  const cents = BigInt(wholePart || "0") * 100n + BigInt(padded);
  return neg ? -cents : cents;
}

function formatCents(cents) {
  const neg = cents < 0n;
  const abs = neg ? -cents : cents;
  const whole = abs / 100n;
  const frac = String(abs % 100n).padStart(2, "0");
  return `${neg ? "-" : ""}${whole}.${frac}`;
}

function extractTag(block, tag) {
  const re = new RegExp(`<${tag}>([^<\\r\\n]+)`, "i");
  const m = block.match(re);
  return m ? m[1].trim() : null;
}

function isFormulaHazard(val) {
  if (!val) return false;
  if (/^[\t\r\n]/.test(val)) return true;
  if (/[\r\n]\s*[=+\-@]/.test(val)) return true;
  const trimmed = val.trimStart();
  if (/^[=+\-@]/.test(trimmed)) {
    if (/^[+-]\d+(?:\.\d+)?$/.test(trimmed)) return false;
    return true;
  }
  return false;
}

export function auditQboText(text) {
  const issues = [];
  const warnings = [];
  const hasOfxHeader = /OFXHEADER\s*:\s*100/i.test(text) || /<\?OFX\b/i.test(text);
  const intuBid = extractTag(text, "INTU\\.BID");
  const acctType = /<CCSTMTRS>/i.test(text) ? "CREDITCARD" : (extractTag(text, "ACCTTYPE") || "UNKNOWN");
  const currency = extractTag(text, "CURDEF") || "UNKNOWN";
  const balAmtRaw = extractTag(text, "BALAMT");
  const ledgerBalanceCents = balAmtRaw !== null ? parseCents(balAmtRaw) : null;

  if (!hasOfxHeader) issues.push("Missing OFXHEADER:100 or <?OFX XML header.");
  if (!intuBid || !/^\d+$/.test(intuBid)) warnings.push("Missing or non-numeric INTU.BID financial institution identifier.");

  const blockRe = /<STMTTRN>([\s\S]*?)(?:<\/STMTTRN>|(?=<STMTTRN>|<\/BANKTRANLIST>))/gi;
  const fitids = new Set();
  const duplicateFitids = [];
  let txCount = 0;
  let invalidAmounts = 0;
  let invalidDates = 0;
  let formulaRiskCount = 0;
  let totalInflowCents = 0n;
  let totalOutflowCents = 0n;
  let netCents = 0n;

  for (const match of text.matchAll(blockRe)) {
    const body = match[1];
    txCount++;
    const fitid = extractTag(body, "FITID");
    const dtPosted = extractTag(body, "DTPOSTED");
    const trnAmt = extractTag(body, "TRNAMT");
    const name = extractTag(body, "NAME") || "";
    const memo = extractTag(body, "MEMO") || "";

    if (!fitid) {
      issues.push(`Transaction #${txCount}: missing FITID.`);
    } else if (fitids.has(fitid)) {
      duplicateFitids.push(fitid);
    } else {
      fitids.add(fitid);
    }

    if (!dtPosted || !/^\d{8}/.test(dtPosted)) invalidDates++;
    const cents = parseCents(trnAmt);
    if (cents === null) {
      invalidAmounts++;
    } else {
      netCents += cents;
      if (cents >= 0n) totalInflowCents += cents;
      else totalOutflowCents += -cents;
    }

    if (isFormulaHazard(name) || isFormulaHazard(memo)) formulaRiskCount++;
  }

  if (txCount === 0) issues.push("No <STMTTRN> transaction blocks found.");
  if (duplicateFitids.length > 0) issues.push(`Found ${duplicateFitids.length} duplicate FITID values.`);
  if (invalidAmounts > 0) issues.push(`Found ${invalidAmounts} transactions with non-numeric TRNAMT values.`);
  if (invalidDates > 0) warnings.push(`Found ${invalidDates} transactions with non-standard DTPOSTED values.`);
  if (formulaRiskCount > 0) warnings.push(`Found ${formulaRiskCount} transactions with potential Excel formula injection payloads in NAME/MEMO.`);

  return {
    ok: issues.length === 0,
    hasOfxHeader,
    intuBid,
    accountType: acctType,
    currency,
    transactions: txCount,
    duplicateFitidCount: duplicateFitids.length,
    invalidAmounts,
    invalidDates,
    formulaRiskCount,
    inflows: formatCents(totalInflowCents),
    outflows: formatCents(totalOutflowCents),
    netChange: formatCents(netCents),
    ledgerBalance: ledgerBalanceCents !== null ? formatCents(ledgerBalanceCents) : null,
    issues,
    warnings,
  };
}

function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes("-h") || args.includes("--help")) {
    console.log("Usage: node cli.mjs <statement.qbo> [--json]");
    console.log("Browser converter: https://www.pdffields.com/qbo-to-excel");
    process.exit(0);
  }
  const filePath = args.find((a) => !a.startsWith("-"));
  const asJson = args.includes("--json");
  if (!filePath) {
    console.error("Error: missing .qbo/.ofx input file path.");
    process.exit(2);
  }
  const stat = fs.statSync(filePath);
  if (stat.size > MAX_BYTES) {
    console.error(`Error: file exceeds ${MAX_BYTES} bytes limit.`);
    process.exit(2);
  }
  const text = fs.readFileSync(filePath, "utf8");
  const report = auditQboText(text);
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`File: ${path.basename(filePath)}`);
    console.log(`Status: ${report.ok ? "PASS" : "FAIL"} | Account: ${report.accountType} (${report.currency}) | INTU.BID: ${report.intuBid || "none"}`);
    console.log(`Transactions: ${report.transactions} | Inflows: ${report.inflows} | Outflows: ${report.outflows} | Net: ${report.netChange}`);
    if (report.ledgerBalance !== null) console.log(`Ledger Balance: ${report.ledgerBalance}`);
    if (report.formulaRiskCount > 0) console.log(`Excel Formula Risks: ${report.formulaRiskCount}`);
    for (const err of report.issues) console.log(`ERROR: ${err}`);
    for (const w of report.warnings) console.log(`WARN: ${w}`);
  }
  process.exit(report.ok ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
