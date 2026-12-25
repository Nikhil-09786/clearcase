# ClearCase

ClearCase checks application documents before they are submitted, then tracks the case until it is finished. It is built around services such as FBI checks, RCMP checks and apostilles.

> Student demo. The rules and day counts are examples, not official requirements. Use made-up documents only. Not affiliated with any agency or company.

## What it does

- **Checklist:** the documents needed depend on the service and country.
- **Pre-checks:** finds expired documents, old reports, missing dates and name mismatches.
- **Tracking:** Draft, Checking, Needs fix, Ready, Submitted, Completed. The server rejects any other order.
- **Deadline risk:** compares the expected finish date with the deadline, emails the customer once, and puts risky cases first.
- **Access history:** customers can see who opened their files.

Customers type the dates and names on each document. The app does not read them from the file, so staff still review every case.

## Security

- Passwords are hashed with bcrypt, and sign-in attempts are limited.
- The session token is in an `HttpOnly`, `SameSite=Strict` cookie.
- Files are encrypted with AES-256-GCM. File type is checked from its contents.
- Staff can open files only for cases assigned to them. Every opening is logged.
- All SQL uses placeholders.

Known limits: no email verification, password reset, virus scanning or encryption key rotation yet.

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
```

The tests drop and rebuild a separate database called `clearcase_test`.
