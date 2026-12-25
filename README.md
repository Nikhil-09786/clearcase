# ClearCase

[![Tests](https://github.com/Nikhil-09786/clearcase/actions/workflows/test.yml/badge.svg)](https://github.com/Nikhil-09786/clearcase/actions/workflows/test.yml)

ClearCase checks application documents before they are submitted, then tracks the case until it is finished. It is built around services such as FBI checks, RCMP checks and apostilles.

> Student demo. The rules and day counts are examples, not official requirements. Use made-up documents only. Not affiliated with any agency or company.

![Staff review page with made-up data](docs/staff-review.png)

## What it does

- **Checklist:** the documents needed depend on the service and country.
- **Pre-checks:** finds expired documents, old reports, missing dates and name mismatches.
- **Passport reader:** fills in the name and expiry date from a photo, inside the browser. The expiry date is used only if its check digit is correct.
- **Tracking:** Draft, Checking, Needs fix, Ready, Submitted, Completed. The server rejects any other order.
- **Deadline risk:** compares the expected finish date with the deadline, emails the customer once, and puts risky cases first.
- **Access history:** customers can see who opened their files.

Other documents are not read automatically: customers type the dates and names, so staff still review every case. The passport reader needs a flat, sharp JPG or PNG that shows both lines at the bottom, and the customer must confirm the result.

![Passport reader with a made-up specimen](docs/passport-reader.png)

## How a case moves

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Checking: customer sends
  Checking --> NeedsFix: check fails or staff send back
  NeedsFix --> Checking: customer sends again
  Checking --> Ready: staff approve
  Ready --> Submitted
  Ready --> NeedsFix
  Submitted --> Completed
  Submitted --> NeedsFix
```

## Security

- Passwords are hashed with bcrypt, and sign-in attempts are limited.
- The session token is in an `HttpOnly`, `SameSite=Strict` cookie.
- Files are encrypted with AES-256-GCM. File type is checked from its contents.
- Staff can open files only for cases assigned to them. Every opening is logged.
- Password reset links work once, for 30 minutes. Changing the password signs out every session.
- Uploaded files are deleted 30 days after a case is completed. The number of days can be changed.
- All SQL uses placeholders.

Known limits: no email verification, virus scanning or encryption key rotation yet.

## Tech

React, Vite, Node.js, Express and MySQL.

## Run it

You need Node.js 20.12 or newer and MySQL 8.

```bash
cd server
npm install
cp .env.example .env      # Windows: copy .env.example .env
# Fill in DB_PASSWORD, JWT_SECRET and FILE_KEY in .env
npm run db:setup
npm run db:demo           # prints a demo password
npm run dev
```

In a second terminal:

```bash
cd client
npm install
npm run dev
```

Open http://localhost:5173. Demo accounts: `customer@example.com`, `staff@example.com` and `admin@example.com`.

## Tests

```bash
cd server
npm test

cd ../client
npm test
```

The server tests drop and rebuild a separate database called `clearcase_test`.

GitHub runs the same tests on MySQL 8.4 after every push.

## Credits

The passport text model is from [tesseractMRZ](https://github.com/DoubangoTelecom/tesseractMRZ) (BSD 3-Clause). Text reading uses [Tesseract.js](https://github.com/naptha/tesseract.js).
