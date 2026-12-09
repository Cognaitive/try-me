// Question bank. Each attempt gets ONE random variant per `slot`, with MCQ options shuffled.
// `correct` is the index into `options` as written here (the server re-maps it after shuffling).
// This file holds answer keys: it ships only as a DB migration, never to the browser.

export const sections = [
  {
    code: "verify", ord: 1, title: "Verify the AI extraction", timeLimitS: 540, autoScored: true,
    instructions:
      "An AI model read the invoice image and produced the table on the right. Some cells are wrong. " +
      "Tick every wrong cell and type the value exactly as it appears on the invoice. Leave correct cells unticked. " +
      "Scoring: +1 for each wrong cell you tick, +1 more if your corrected value is right, -1 for ticking a cell that was already correct.",
  },
  {
    code: "numeric", ord: 2, title: "Numbers check", timeLimitS: 300, autoScored: true,
    instructions: "Calculate each answer in rupees, to 2 decimal places where needed. A calculator is allowed. Type numbers only (commas are fine).",
  },
  {
    code: "sql", ord: 3, title: "SQL", timeLimitS: 480, autoScored: true,
    instructions: "All questions use the small sample database shown below (PostgreSQL). For typed answers, give only the value the query returns.",
  },
  {
    code: "python", ord: 4, title: "Python & data cleaning", timeLimitS: 300, autoScored: true,
    instructions: "Questions about cleaning data with Python / pandas. Pick the best answer.",
  },
  {
    code: "quality", ord: 5, title: "Data quality & modelling judgement", timeLimitS: 300, autoScored: true,
    instructions: "Pick the best answer for each real-world situation.",
  },
  {
    code: "written", ord: 6, title: "Written answers & prompt writing", timeLimitS: 720, autoScored: false,
    instructions:
      "These three questions are about working with AI on real client data: setting rules when a model needs correcting, putting guardrails around data, and writing a prompt. " +
      "Answer the first two briefly in your own words (a few sentences each); for the last one, write the actual prompt. They are read by the hiring team and are not auto-scored.",
  },
];

export const sqlContext = `Tables
  customers(customer_id PK, name, city)
  orders(order_id PK, customer_id FK -> customers, order_date, status)   -- status: 'paid' | 'cancelled' | 'pending'
  order_items(order_id FK -> orders, sku, qty, unit_price)

customers                     orders
customer_id | name  | city    order_id | customer_id | order_date | status
------------+-------+------   ---------+-------------+------------+----------
1           | Asha  | Delhi   101      | 1           | 2026-07-02 | paid
2           | Bilal | Mumbai  102      | 1           | 2026-07-15 | cancelled
3           | Chen  | Delhi   103      | 2           | 2026-07-20 | paid
4           | Divya | Pune    104      | 3           | 2026-08-01 | paid
                              105      | 3           | 2026-08-03 | pending
                              106      | 2           | 2026-08-09 | paid

order_items
order_id | sku   | qty | unit_price
---------+-------+-----+-----------
101      | TS-01 | 2   | 250
101      | PL-02 | 1   | 400
102      | TS-01 | 5   | 250
103      | JN-07 | 2   | 900
104      | TS-01 | 3   | 250
104      | JN-07 | 1   | 900
105      | PL-02 | 4   | 400
106      | TS-01 | 1   | 250`;

const mcq = (id, section, slot, prompt, options, correct, extra = {}) => ({
  id, section, slot, kind: "mcq", points: 1, prompt, payload: { options, ...extra }, answer: { correct },
});
const short = (id, section, slot, prompt, accepted, extra = {}) => ({
  id, section, slot, kind: "short", points: 2, prompt, payload: extra, answer: { accepted },
});
const numeric = (id, slot, gen, prompt) => ({
  id, section: "numeric", slot, kind: "numeric_gen", points: 2, prompt, payload: {}, answer: { gen, tol: 0.011 },
});
const free = (id, slot, prompt, extra = {}) => ({
  id, section: "written", slot, kind: "free", points: 0, prompt, payload: { maxLen: 1500, ...extra }, answer: {},
});

export const questions = [
  // ---- numeric (values generated per attempt by screening.gen_numeric) ----
  numeric("num.line.m", "num1", "line_amount",
    "A delivery challan line reads {qty} metres of fabric at ₹{rate} per metre. What is the line amount in ₹?"),
  numeric("num.line.pcs", "num1", "line_amount",
    "An invoice line reads {qty} pieces at ₹{rate} per piece. What is the line amount in ₹?"),
  numeric("num.gst.intra", "num2", "gst_intra_total",
    "Taxable value is ₹{taxable}. It is an intra-state sale at {rate}% GST (CGST {half}% + SGST {half}%). Round each tax component to 2 decimals. What is the invoice grand total in ₹?"),
  numeric("num.gst.igst", "num2", "igst_total",
    "Taxable value is ₹{taxable}. It is an inter-state sale at {rate}% IGST. Round the tax to 2 decimals. What is the invoice grand total in ₹?"),
  numeric("num.discount", "num3", "discount_taxable",
    "A line has {qty} metres at ₹{rate} per metre with a {disc}% trade discount. What is the taxable value after the discount, in ₹ (2 decimals)?"),
  numeric("num.igst.amt", "num3", "igst_amount",
    "Taxable value is ₹{taxable} on an inter-state sale with {rate}% IGST. What is the IGST amount in ₹ (2 decimals)?"),
  numeric("num.reverse", "num4", "reverse_gst",
    "A bill shows ₹{gross} including {rate}% GST. What is the taxable value (before GST) in ₹, to 2 decimals?"),
  numeric("num.cgst", "num4", "cgst_amount",
    "Taxable value is ₹{taxable} on an intra-state sale at {rate}% GST. What is the CGST amount in ₹ (2 decimals)?"),

  // ---- SQL: multiple choice ----
  mcq("sql.join.list", "sql", "sql1",
    "Which query lists EVERY customer, including customers with no orders, with their number of orders (0 for none)?",
    [
      "SELECT c.name, COUNT(o.order_id) FROM customers c LEFT JOIN orders o ON o.customer_id = c.customer_id GROUP BY c.name;",
      "SELECT c.name, COUNT(*) FROM customers c LEFT JOIN orders o ON o.customer_id = c.customer_id GROUP BY c.name;",
      "SELECT c.name, COUNT(o.order_id) FROM customers c JOIN orders o ON o.customer_id = c.customer_id GROUP BY c.name;",
      "SELECT c.name, COUNT(o.order_id) FROM orders o LEFT JOIN customers c ON o.customer_id = c.customer_id GROUP BY c.name;",
    ], 0, { optionsAreCode: true }),
  mcq("sql.join.where", "sql", "sql1",
    "A query does customers LEFT JOIN orders, then adds WHERE o.status = 'paid'. What happens to customers who have no orders?",
    [
      "They are removed, because o.status is NULL for them and NULL = 'paid' is not true",
      "They stay in the result with NULL order columns",
      "The query raises an error",
      "They appear with status 'paid'",
    ], 0),
  mcq("sql.having.city", "sql", "sql2",
    "Which query returns the cities that have more than one customer?",
    [
      "SELECT city FROM customers GROUP BY city HAVING COUNT(*) > 1;",
      "SELECT city FROM customers WHERE COUNT(*) > 1 GROUP BY city;",
      "SELECT city, COUNT(*) > 1 FROM customers GROUP BY city;",
      "SELECT DISTINCT city FROM customers HAVING COUNT(*) > 1;",
    ], 0, { optionsAreCode: true }),
  mcq("sql.groupby.err", "sql", "sql2",
    "In PostgreSQL, what does this return?\nSELECT customer_id, order_date, COUNT(*) FROM orders GROUP BY customer_id;",
    [
      "An error: order_date must appear in GROUP BY or be used in an aggregate",
      "One row per customer with their latest order_date",
      "One row per customer with an arbitrary order_date",
      "One row per order",
    ], 0),
  mcq("sql.dupsum", "sql", "sql3",
    "By mistake, every order_items row for order 104 was loaded twice. What does SELECT SUM(qty * unit_price) FROM order_items WHERE order_id = 104; now return?",
    ["3300", "1650", "1650, with a duplicate warning", "An error"], 0),
  mcq("sql.avgnull", "sql", "sql3",
    "A column discount is NULL for some rows. What does AVG(discount) do with those rows?",
    [
      "Ignores them: the average is over non-NULL values only",
      "Treats them as 0",
      "Returns NULL if any value is NULL",
      "Raises an error",
    ], 0),
  mcq("sql.dupfind", "sql", "sql3",
    "Which query finds invoice numbers that appear more than once in invoices(invoice_no, ...)?",
    [
      "SELECT invoice_no, COUNT(*) FROM invoices GROUP BY invoice_no HAVING COUNT(*) > 1;",
      "SELECT DISTINCT invoice_no FROM invoices;",
      "SELECT invoice_no FROM invoices WHERE COUNT(invoice_no) > 1;",
      "SELECT invoice_no FROM invoices GROUP BY invoice_no HAVING COUNT(*) = 1;",
    ], 0, { optionsAreCode: true }),

  // ---- SQL: typed answers (graded by normalised exact match) ----
  short("sql.sa.noorders", "sql", "sql4",
    "What number does this query return?",
    ["1"], { code: "SELECT COUNT(*)\nFROM customers c\nLEFT JOIN orders o ON o.customer_id = c.customer_id\nWHERE o.order_id IS NULL;" }),
  short("sql.sa.paidcust", "sql", "sql4",
    "What number does this query return?",
    ["3"], { code: "SELECT COUNT(DISTINCT customer_id)\nFROM orders\nWHERE status = 'paid';" }),
  short("sql.sa.delhiorders", "sql", "sql4",
    "What number does this query return?",
    ["4"], { code: "SELECT COUNT(*)\nFROM orders o\nJOIN customers c ON c.customer_id = o.customer_id\nWHERE c.city = 'Delhi';" }),
  short("sql.sa.paidrev", "sql", "sql5",
    "What value does this query return?",
    ["4600"], { code: "SELECT SUM(oi.qty * oi.unit_price)\nFROM order_items oi\nJOIN orders o ON o.order_id = oi.order_id\nWHERE o.status = 'paid';" }),
  short("sql.sa.ts01", "sql", "sql5",
    "What value does this query return?",
    ["6"], { code: "SELECT SUM(oi.qty)\nFROM order_items oi\nJOIN orders o ON o.order_id = oi.order_id\nWHERE o.status = 'paid' AND oi.sku = 'TS-01';" }),
  short("sql.sa.topcust", "sql", "sql5",
    "What value does this query return?",
    ["Bilal"], { code: "SELECT c.name\nFROM customers c\nJOIN orders o ON o.customer_id = c.customer_id\nJOIN order_items oi ON oi.order_id = o.order_id\nWHERE o.status = 'paid'\nGROUP BY c.name\nORDER BY SUM(oi.qty * oi.unit_price) DESC\nLIMIT 1;" }),
  short("sql.sa.delhirev", "sql", "sql5",
    "What value does this query return?",
    ["2550"], { code: "SELECT SUM(oi.qty * oi.unit_price)\nFROM order_items oi\nJOIN orders o ON o.order_id = oi.order_id\nJOIN customers c ON c.customer_id = o.customer_id\nWHERE c.city = 'Delhi' AND o.status = 'paid';" }),

  // ---- Python / pandas ----
  mcq("py.dedup.last", "python", "py1",
    'What does df.drop_duplicates(subset=["invoice_no"], keep="last") do?',
    [
      "Keeps one row per invoice_no: the last occurrence",
      "Removes every row whose invoice_no appears more than once",
      "Keeps one row per invoice_no: the first occurrence",
      "Removes only rows that are identical in every column",
    ], 0),
  mcq("py.dedup.counts", "python", "py1",
    'A DataFrame has 1,000 rows. df["invoice_no"].nunique() returns 940 and df.duplicated().sum() returns 25. What can you conclude?',
    [
      "25 rows are exact copies of an earlier row, and some invoice numbers repeat with different values in other columns",
      "There are exactly 60 rows that are exact duplicates",
      "940 rows are duplicates",
      "Dropping exact duplicates will leave 940 rows",
    ], 0),
  mcq("py.date.ddmm", "python", "py2",
    'A supplier file has dates like "03/04/2026" meaning 3 April 2026 (DD/MM/YYYY). Which parse is correct?',
    [
      'pd.to_datetime(df["date"], format="%d/%m/%Y")',
      'pd.to_datetime(df["date"])',
      'pd.to_datetime(df["date"], format="%m/%d/%Y")',
      'df["date"].astype("datetime64[ns]")',
    ], 0, { optionsAreCode: true }),
  mcq("py.date.coerce", "python", "py2",
    'What does pd.to_datetime(pd.Series(["31-02-2026"]), format="%d-%m-%Y", errors="coerce") give?',
    ["NaT (not a time), because 31 February does not exist", "2026-02-28", "2026-03-03", "It raises an error"], 0),
  mcq("py.clean.amount", "python", "py3",
    'An amount column has text values like "₹1,250.00", "980" and " 1,005.5 ". What is the best way to make it numeric?',
    [
      'pd.to_numeric(df["amount"].str.replace(r"[₹,\\s]", "", regex=True), errors="coerce"), then check the rows that became NaN',
      'df["amount"].astype(float)',
      'df["amount"].str.strip().astype(int)',
      'Delete the rows that contain "₹"',
    ], 0),
  mcq("py.clean.objsum", "python", "py3",
    'df["qty"].sum() returns "12512040" instead of a number. What is the most likely cause?',
    [
      "qty is stored as text (object dtype), so sum() joins the strings",
      "The column has missing values",
      "Integer overflow",
      "The index was not reset",
    ], 0),
  mcq("py.na.dropna", "python", "py4",
    "An invoice table has an optional notes column that is empty for most rows. What does df.dropna() do?",
    [
      "Drops every row with any missing value, so most valid invoices are lost",
      "Drops only rows where every column is missing",
      "Drops the notes column",
      "Fills missing values with 0",
    ], 0),
  mcq("py.na.groupby", "python", "py4",
    'With default settings, what does df.groupby("vendor")["amount"].sum() do with rows where vendor is NaN?',
    ["Leaves them out of the result", "Groups them under a 'NaN' row", "Raises an error", "Adds them to the first group"], 0),
  mcq("py.merge.dupkey", "python", "py5",
    'invoices.merge(vendors, on="vendor_id", how="left") returns MORE rows than invoices had. Why?',
    [
      "vendors contains some vendor_id values more than once",
      "Some invoices have no matching vendor",
      "A left merge always adds rows",
      "The column names differ in case",
    ], 0),
  mcq("py.merge.dtype", "python", "py5",
    'You merge two tables on vendor_id. In one it is an integer (101), in the other a string ("101"). What happens?',
    [
      "pandas raises an error (or nothing matches) until both keys are converted to the same type",
      "pandas matches them correctly automatically",
      "Rows are matched by position instead",
      "The vendor_id column is dropped",
    ], 0),

  // ---- Data quality & modelling ----
  mcq("dq.ocr.o0", "quality", "dq1",
    'An OCR model reads "1,250.00" on an invoice as "1,25O.00". How should you log this error?',
    [
      "Character confusion (letter O read for digit 0); the value fails numeric validation",
      "Wrong field mapping",
      "Missing value",
      "Rounding error",
    ], 0),
  mcq("dq.ocr.decimal", "quality", "dq1",
    "The invoice image shows a rate of 86.50 but the model extracted 865.0. What kind of error is this?",
    [
      "Decimal point misplaced (a separator was misread or dropped)",
      "Digits transposed",
      "Value taken from the wrong row",
      "Correct value, just a different format",
    ], 0),
  mcq("dq.schema.key", "quality", "dq2",
    "You store purchase invoices from many suppliers. What is the best uniqueness rule to stop the same invoice being loaded twice?",
    [
      "Unique on (supplier GSTIN, invoice number, financial year)",
      "Unique on invoice number alone",
      "Unique on invoice date",
      "Unique on total amount",
    ], 0),
  mcq("dq.schema.lines", "quality", "dq2",
    "How should invoice line items be stored for analysis?",
    [
      "A separate invoice_lines table, one row per line, with a foreign key to invoices",
      "As one long text column on the invoice row",
      "As columns item1, item2, item3 ... on the invoice row",
      "In a separate table for each supplier",
    ], 0),
  mcq("dq.metric.summary", "quality", "dq3",
    "Model v2 extracted 1,000 fields; 920 match the ground truth. 40 of the 80 errors are in the date field. Which summary is best?",
    [
      "Field accuracy is 92%; dates cause half the errors, so check date-format handling first",
      "Accuracy is 8%",
      "The model is 92% accurate on every field",
      "Date accuracy is 50%",
    ], 0),
  mcq("dq.metric.fair", "quality", "dq3",
    "What do you need to compare two model versions fairly?",
    [
      "The same frozen evaluation set and the same scoring rules for both versions",
      "A fresh random sample for each version",
      "Only the fields both versions got right",
      "Whichever version extracted more fields",
    ], 0),
  mcq("dq.valid.totals", "quality", "dq4",
    "Which automatic check catches the most errors in extracted invoice amounts for the least effort?",
    [
      "Recompute qty × rate per line and lines + tax = total; flag mismatches above ₹1",
      "Check that the total is positive",
      "Check that the total has two decimals",
      "Manually review every invoice",
    ], 0),
  mcq("dq.valid.gstin", "quality", "dq4",
    "An extracted GSTIN is 14 characters long. What should you do?",
    [
      "Flag it as invalid (a GSTIN has 15 characters) and check it against the source document",
      "Pad it with a zero to make 15 characters",
      "Silently drop the row",
      "Accept it as is",
    ], 0),
  mcq("dq.handling.share", "quality", "dq5",
    "A colleague needs some client invoices to label. How do you share them?",
    [
      "Through the approved internal workspace with access controls, never personal email or chat apps",
      "A public drive link",
      "Photos over WhatsApp",
      "From your personal email",
    ], 0),
  mcq("dq.handling.conflict", "quality", "dq5",
    "Two data sources give different addresses for the same vendor. What do you do?",
    [
      "Keep both with their source and date, flag the conflict, and confirm against the document or owner",
      "Keep the longer address",
      "Silently overwrite with the newest one",
      "Delete both",
    ], 0),

  // ---- Written (manual review) ----
  free("w.finetune.rules", "w1",
    "An AI extractor keeps making the same kind of mistake on invoices (for example dates or GSTIN). In a few sentences, how would you handle that — when would you add a rule, when would you collect more labelled examples, and when would you keep a human check? Give one example of a rule you would set for the AI."),
  free("w.guardrails.leak", "w2",
    "Client invoices include names, GSTINs and amounts. In a few sentences, how would you set guardrails so an AI tool cannot leak that data? Mention what the AI must not do, where files should live, and what you would do if a teammate wanted to paste a real invoice into a public chatbot."),
  // Sample data is fictional (dummy GSTIN pattern, masked phone and bank numbers).
  free("w.prompt.invoice", "w3",
    "Prompt-writing scenario. A client wants an LLM to turn purchase invoices like the fictional sample below into JSON for their accounts system. " +
    "Write the ACTUAL PROMPT you would give the model (the prompt itself, not a description of it). Your prompt must: " +
    "(1) extract invoice_number, invoice_date (YYYY-MM-DD), seller_name, seller_gstin, buyer_name, line_items (description, quantity, rate, amount), taxable_value, tax_amount and grand_total; " +
    "(2) say exactly what to do when a field is missing or unreadable (no guessing, and no calculating a value that is not printed); " +
    "(3) return only valid JSON in a fixed shape, with no extra text; " +
    "(4) refuse to output personal data that was not asked for (phone numbers, email addresses, bank details, signatures), even if it appears on the invoice.",
    {
      maxLen: 3000,
      code:
        "TAX INVOICE            No: SV/24-25/0187      Date: 07-03-2025\n" +
        "Seller: Sample Weaves Pvt Ltd, GSTIN 07AAAAA0000A1Z5\n" +
        "Buyer:  Demo Garments LLP      Phone: 98XXXXXX10\n" +
        "1. Cotton fabric      120 m  @ 85.00          = 10,200.00\n" +
        "2. Polyester lining    40 m  @ [unreadable]   =  2,400.00\n" +
        "Taxable value 12,600.00   IGST @ 5% 630.00   Grand total 13,230.00\n" +
        "Bank: A/c XXXXXXXX1234   IFSC XXXX0000000",
    }),
];
