# MedQMS

An end-to-end quality and operations system for medical device companies, built around ISO 13485:2016. It has 19 departments and 114 functions, and what one department signs controls what the next can do.

It needs Node.js 22.13 or later and has no other dependencies.

## Try it with a sample company

```sh
npm run demo
DB_PATH=data/demo.db npm start
```

Open http://127.0.0.1:3000 and sign in as `author`, `approver`, `operator`, `inspector`, `auditor` or `admin`. The password is `demo-password-1`. Two people are needed because authors cannot approve their own records.

## Start for real

`npm start` creates `data/qms.db` and prints a setup code for the first administrator. The administrator creates users and gives each one member or manager rights per department. Administrators have no quality rights unless they are given some.

| Setting | Default | Use |
|---|---|---|
| `DB_PATH` | `data/qms.db` | Database file |
| `HOST`, `PORT` | `127.0.0.1`, `3000` | Address. Put an HTTPS proxy in front before others connect |
| `SECURE_COOKIE` | off | Set to `1` behind HTTPS |
| `BACKUP_DIR` | `data/backup` | Target of `npm run backup`, which also checks the copy |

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
| `server/modules/` | One file per department: fields, steps, roles, clauses |
| `server/rules.js` | Cross-department rules: what blocks a step, what follows from it |
| `server/engine.js` | Permissions, workflow, signatures, audit trail, stock ledger |
| `server/reports.js` | Traceability, indicators, matrices |
| `public/` | Screens, drawn from the module definitions |
| `docs/MODULES.md` | Every function and the full clause table |
| `docs/VALIDATION.md` | What you must do before using it for regulated records |

To add a function, describe it in its department file. The screens, permissions, audit trail and clause table follow from that.

`npm test` runs the checks.
