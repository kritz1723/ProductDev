# MedQMS

An end-to-end quality and operations system for medical device companies, built around ISO 13485:2016. It has 19 departments and 153 functions, and what one department signs controls what the next can do.

It needs Node.js 22.13 or later and has no other dependencies. Every function's list has a **Workflow** view with its steps, who does them and what is signed.

## Try it with a sample company

```sh
npm run demo
DB_PATH=data/demo.db npm start
```

Open http://127.0.0.1:3000 and sign in as `author`, `approver`, `operator`, `inspector`, `auditor` or `admin`. The password is `demo-password-1`. Two people are needed because authors cannot approve their own records.

## Start for real

`npm start` creates `data/qms.db` and prints a setup code for the first administrator. The administrator creates users and gives each one roles. Starter roles exist for every department (staff and manager), plus reader, document controller and external auditor. Administrators have no quality rights unless they are given a role.

| Setting | Default | Use |
|---|---|---|
| `DB_PATH` | `data/qms.db` | Database file |
| `HOST`, `PORT` | `127.0.0.1`, `3000` | Address. Put an HTTPS proxy in front before others connect |
| `SECURE_COOKIE` | off | Set to `1` behind HTTPS |
| `BACKUP_DIR` | `data/backup` | Target of `npm run backup`, which also checks the copy |

## Put it online

**The demo** runs the same engine in the browser, on a sample company. Visitors can add, sign and approve records in every department, work as different people, and follow eight guided workflows. Their changes stay in their own browser, never on a server, and "Start over" removes them. It is for trying out only: do not enter real records. `npm run build:demo` writes it to `demo/dist` as plain files, and `vercel.json` makes Vercel do the same. On each push to `main`, `.github/workflows/pages.yml` runs the tests, builds the demo and deploys it to GitHub Pages.

**The working system** needs one server with a permanent disk, because all records are in one database file. Serverless hosts lose that file. `render.yaml` describes such a server for Render: create a Blueprint from this repository, then read the setup code in the service log and create the administrator at once. Copy the backups to another place regularly, since a backup on the same disk is lost with it.

## Pages, documents, print and download

- **Pages** hold text and Excel-style tables: formulas, copy and paste from Excel, fill down, undo, and `.xlsx` or `.csv` import. Limits are 500 rows and 30 columns per table.
- **Build document** turns a page into a controlled document. Tables are copied with their source and date, so an approved document never changes when the page does.
- **Print or download** makes a PDF, Excel, CSV, or a ZIP with the attached files. Drafts carry a watermark, each printed copy gets a number, and every file is written to the audit trail.
- The PDF font covers Latin, Greek and Cyrillic. For other scripts, such as Devanagari, use "Print from the browser". That route has no copy number and is not logged.

## Regulatory Affairs

- **Three requirement sets:** India (CDSCO, Medical Devices Rules 2017), European Union (CE, Regulation 2017/745) and United States (FDA, 510(k)). Markets, class and properties in the medical device file decide which requirements apply.
- **Proof comes from the other departments.** Each requirement looks for its signed record and says what is missing and which department has it.
- **Dates are calculated:** event reports, field action, retention fees, certificates, safety reports, and notices about changes.
- **Not covered:** in vitro diagnostics, and US premarket approval (PMA). The lists are our own short wording. A regulatory expert has to confirm them for each device before use.

## Roles

Each role grants View, Create, Edit, Approve, Export and Print per department. A single function can be set separately. Several roles add up. Confidential registers (health, recruitment) need edit rights or an explicit grant. A role without Print or Export cannot stop someone photographing or printing a screen they are allowed to see.

## Design defaults

The menu has four levels: section, department, function group and function. Every page shows the same path above its title. There are no long pages: every page opens in tabs, a tab with several sections has a side menu that shows one at a time, and long tables, lists and forms are divided to fit the window.

**Design defaults** in the menu sets brand, theme, typeface, sizes, corners, spacing, contrast, menu style and levels, tables, forms, date and number formats, print layout and quality time limits for everyone. Each user can still choose their own theme, text size, spacing, contrast and movement.

## How the departments connect

Market need → design gates → design transfer → device master record → approved supplier → order → receipt → incoming inspection → work order → final inspection → batch release → dispatch → installation → service → complaint → vigilance and CAPA → management review.

Examples of what the system refuses:

- ordering from a supplier that is not approved or is overdue for re-evaluation
- issuing material that is in quarantine, on hold or expired
- completing a work order with an untrained operator or an out-of-calibration instrument
- accepting an order or shipping where the device has no valid market authorisation
- approving your own record, or closing a design phase with gaps in the trace matrix
- paying a supplier bill that does not match the order and the receipt

## Code map

| Path | Content |
|---|---|
| `modules/` | Departments in their own folder: fields and steps, rules, addresses, printing, calculations and screens. Design and Development, QMS, Purchase, Stores, Production, Quality Control, Maintenance & Calibration and Regulatory Affairs are done, the others follow |
| `server/modules/` | The other departments, one file each, until they are built out |
| `server/rules.js` | Cross-department rules: what blocks a step, what follows from it |
| `server/engine.js` | Permissions, workflow, signatures, audit trail, stock ledger |
| `server/reports.js` | Traceability, indicators, matrices |
| `server/rbac.js`, `shared/access.js` | Roles and what they add up to |
| `server/print.js` | Files that leave the system, with their audit entries |
| `shared/` | Formulas, PDF, Excel and design defaults, used by server and browser |
| `public/` | Screens, drawn from the module definitions |
| `demo/` | The demo for a plain web host: `node.js` stands in for Node.js, `flows.js` holds the guided workflows, `vendor/` is SQLite for the browser (sql.js 1.17.0, MIT) |
| `docs/MODULES.md` | Every function and the full clause table |
| `docs/VALIDATION.md` | What you must do before using it for regulated records |

To add a function, describe it in its department file. The screens, permissions, audit trail and clause table follow from that.

`npm test` runs the checks.

The typeface is Inter, under the SIL Open Font License (`server/fonts/LICENSE`).
