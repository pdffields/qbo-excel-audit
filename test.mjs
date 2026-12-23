import assert from "node:assert/strict";
import { auditQboText } from "./cli.mjs";

const validQbo = `OFXHEADER:100
DATA:OFXSGML
<OFX>
<SIGNONMSGSRSV1><SONRS><FI><ORG>Chase</ORG></FI><INTU.BID>10898</INTU.BID></SONRS></SIGNONMSGSRSV1>
<BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>USD</CURDEF><BANKACCTFROM><ACCTTYPE>CHECKING</ACCTTYPE></BANKACCTFROM>
<BANKTRANLIST>
<STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20261201</DTPOSTED><TRNAMT>1250.50</TRNAMT><FITID>TX1</FITID><NAME>Client Payment</NAME></STMTTRN>
<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261202</DTPOSTED><TRNAMT>-45.25</TRNAMT><FITID>TX2</FITID><NAME>=CMD|calc</NAME></STMTTRN>
</BANKTRANLIST>
<LEDGERBAL><BALAMT>1205.25</BALAMT></LEDGERBAL>
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>`;

const r1 = auditQboText(validQbo);
assert.equal(r1.ok, true);
assert.equal(r1.transactions, 2);
assert.equal(r1.netChange, "1205.25");
assert.equal(r1.formulaRiskCount, 1);

const dupQbo = validQbo.replace("TX2", "TX1");
const r2 = auditQboText(dupQbo);
assert.equal(r2.ok, false);
assert.equal(r2.duplicateFitidCount, 1);

const emptyQbo = "OFXHEADER:100\n<OFX></OFX>";
const r3 = auditQboText(emptyQbo);
assert.equal(r3.ok, false);
assert.equal(r3.transactions, 0);

console.log("qbo-excel-audit tests: 3/3 passed");
