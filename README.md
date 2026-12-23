# qbo-excel-audit

Zero-dependency Node.js CLI to audit QuickBooks Web Connect `.qbo` and `.ofx` bank statements before converting them to Excel workbooks.

Need a browser-local visual converter that turns `.qbo` files directly into clean `.xlsx` Excel sheets with exact decimal amounts and OWASP formula protection? Try [PDFFields QBO to Excel](https://www.pdffields.com/qbo-to-excel).

## What it checks

- `OFXHEADER:100` / `<?OFX` header and `INTU.BID` financial institution identifier
- Checking, Savings, and Credit Card (`CCSTMTRS`) account structure and currency
- Duplicate `FITID` transaction identifiers
- Exact `BigInt` cent inflow, outflow, and net change totals compared against `BALAMT`
- Potential Excel formula injection payloads (`=`, `+`, `-`, `@`, control prefixes) inside `NAME` and `MEMO` fields

## Usage

```bash
node cli.mjs statement.qbo
node cli.mjs statement.qbo --json
```

## Run tests

```bash
node test.mjs
```

## License

MIT
