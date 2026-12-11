# Employee Portal

An interactive employee portal built with **plain HTML, CSS and JavaScript**. It has no frameworks, no build step and no backend. Employees raise requests (IT Support, Travel, Stationery, Other) and submit expense claims with receipts. Managers review, approve or reject them and track trends on an analytics dashboard.

All data lives in the browser's `localStorage`, so the app behaves like a real system (it survives reloads and stays in sync across tabs) without a server.

---

## Running it locally

There is nothing to install or build.

### Option 1: VS Code Live Server (recommended)

1. Open this folder in VS Code.
2. Install the **Live Server** extension (by Ritwick Dey) if you don't have it.
3. Right-click `index.html` and choose **Open with Live Server**.
4. The portal opens at `http://127.0.0.1:5500/index.html`.

### Option 2: Any static file server

```bash
# Python 3
python -m http.server 8080
# or Node
npx serve .
```

Then visit `http://localhost:8080`.

### Option 3: Open the file directly

Double-clicking `index.html` also works. The scripts are classic `<script>` tags, not ES modules, so browsers don't block them on `file://`. Note that `localStorage` on `file://` URLs is shared differently between browsers, so a local server gives the most predictable results.

> **Internet needed for charts.** Chart.js is loaded from the jsDelivr CDN. If you're offline, every chart shows a short message instead, and the **"Show data table"** under each chart still shows the numbers.

---

## Mock login and roles

There is **no real authentication**. `index.html` is a role switcher:

1. Choose a role: **Employee** or **Manager / Admin**.
2. Pick one of the demo users for that role.
3. Click **Continue**.

The choice is saved as a session object in `localStorage` (`ep_session = { userId, role, signedInAt }`).

| Demo user    | Role     | Department  |
|--------------|----------|-------------|
| Aisha Khan   | Employee | Engineering |
| Daniel Ortiz | Employee | Sales       |
| Priya Nair   | Employee | Marketing   |
| Liam Chen    | Employee | Finance     |
| Sofia Rossi  | Employee | Operations  |
| Morgan Blake | Manager  | Engineering |
| Jordan Ellis | Manager  | Operations  |

**Route guard.** Every app page declares the role it needs, for example `<body data-role="manager">`. `js/layout.js` checks the session before anything renders:

- No session → redirect to `index.html`.
- Wrong role → redirect to that role's home page (`dashboard.html` for employees, `approvals.html` for managers).

Use the user menu (top right) to **switch user/role**, **sign out**, or **reset the demo data**.

### Try the full workflow

1. Sign in as **Aisha Khan** (Employee). Submit a Travel request and an expense with a receipt image.
2. Switch to **Morgan Blake** (Manager). Both items appear in the **Approval Queue**. Approve one, and reject the other (rejecting requires a comment).
3. Switch back to **Aisha Khan**. The 🔔 bell shows the new notifications. Click one to open that request with its full history.

Tip: keep two tabs open, one as each role. The `storage` event keeps the bell, the tables and the queue in sync across tabs.

---

## Features

### Employee

| Page | What it does |
|------|--------------|
| **Dashboard** (`dashboard.html`) | Summary cards (total, pending, approved, rejected, total expenses), a *requests by type* bar chart, a *monthly expenses* line chart, recent activity and quick actions. |
| **New Request** (`new-request.html`) | A type selector that changes the form: IT shows category, urgency, issue and asset tag; Travel shows destination, dates, mode, purpose and cost; Stationery shows item, quantity and location; Other shows subject and description. Every type also has priority and comments. Supports `?type=Travel` deep links. |
| **Submit Expense** (`expenses.html`) | Category, amount, date, description and a drag-and-drop receipt upload. Accepts JPG/PNG/GIF/WEBP/PDF up to **2 MB**. Images are resized on a canvas (max 1000px, JPEG) before they are saved as base64. PDFs are stored as base64 and can be reopened. |
| **My Requests** (`my-requests.html`) | Table of all the employee's requests and claims with status badges. Has keyword search, filters for type, status and date range, sortable columns, pagination and a detail modal with a history timeline. |
| **Notifications** | Bell icon with an unread badge. The dropdown lists recent status changes, for example *"Your Travel request REQ-1049 was approved by Morgan Blake."* |

### Manager / Admin

| Page | What it does |
|------|--------------|
| **Approval Queue** (`approvals.html`) | Cards for every pending item across all employees. Has kind tabs (All / Requests / Expenses), sorting, and items waiting more than 3 days are flagged. **Approve** takes an optional comment; **Reject** requires one. |
| **All Requests** (`all-requests.html`) | Full history with search and filters (employee, type, status, date range), sortable columns and **CSV export** of the filtered view. The detail modal offers Approve / Reject / **Mark completed**. |
| **Analytics** (`analytics.html`) | KPIs (volume, approval rate, average time to decision, approved spend) and charts: volume by type, approval outcomes by type (100% stacked), submissions over time, approved expense amounts over time and approved spend by category. One date-range filter controls the whole page. |

### Status workflow

```
Pending ──► Approved ──► Completed
   │
   └──────► Rejected   (comment required)
```

Each transition is appended to the record's `history`, stamped with the manager's id and time, and creates a notification for the employee. Allowed transitions are enforced in `EP.requests.updateStatus()`.

---

## Project structure

```
/
├── index.html            Login / role switcher
├── dashboard.html        Employee: dashboard
├── new-request.html      Employee: dynamic request form
├── expenses.html         Employee: expense claim + receipt upload
├── my-requests.html      Employee: own requests & claims
├── approvals.html        Manager: approval queue
├── all-requests.html     Manager: full history + CSV export
├── analytics.html        Manager: analytics dashboard
├── css/
│   └── styles.css        Design tokens (CSS variables), components, responsive breakpoints
└── js/
    ├── storage.js        localStorage helpers, session, id counters, seed/mock data generator
    ├── ui.js             DOM helpers, formatting, icons, badges, toasts, modal, record detail view
    ├── validation.js     Declarative form validation with inline, accessible error messages
    ├── notifications.js  Notification data, message templates, bell + dropdown UI
    ├── requests.js       Request/expense CRUD, status workflow, search/filter/sort, stats
    ├── charts.js         Chart.js defaults, palette, chart builders, time-bucket aggregation
    ├── record-table.js   Reusable searchable/sortable/paginated table (My Requests, All Requests)
    ├── decisions.js      Approve / Reject / Complete dialogs for managers
    ├── layout.js         Route guard, sidebar, top bar, user menu, mobile navigation
    └── pages/            One small script per page (wires the shared modules together)
        ├── login.js  dashboard.js  new-request.js  expenses.js  my-requests.js
        └── approvals.js  all-requests.js  analytics.js
```

### How the JavaScript is organised

- Every module attaches to one global namespace, `window.EP` (Employee Portal): `EP.storage`, `EP.ui`, `EP.validation`, `EP.notifications`, `EP.requests`, `EP.charts`, `EP.RecordTable`, `EP.decisions`, `EP.app`.
- Scripts load in dependency order at the end of `<body>`. Each page loads only what it needs, and its page script runs last.
- Page code runs inside `EP.app.onReady(user => …)`, which only fires if the route guard allowed the visit.
- There are **no inline event handlers**. All behaviour is attached with `addEventListener`, often through event delegation on a container.
- Modules communicate with DOM events: `ep:data-changed` (requests/expenses changed) and `ep:notifications-changed`. The `storage` event carries changes across tabs.

### Data model (`localStorage` keys)

| Key | Contents |
|-----|----------|
| `ep_users` | Demo users `{ id, name, role, title, department }` |
| `ep_requests` | Requests `{ id: 'REQ-1001', kind: 'request', type, employeeId, priority, details: {…}, comments, status, createdAt, updatedAt, reviewedBy, reviewedAt, reviewComment, history: [] }` |
| `ep_expenses` | Expense claims `{ id: 'EXP-1001', kind: 'expense', type: 'Expense', category, amount, date, description, receipt: { name, mime, size, isImage, dataUrl } \| null, status, …, history: [] }` |
| `ep_notifications` | `{ id, userId, recordId, tone, message, comment, createdAt, read }` |
| `ep_counters` | Next sequential id per prefix (`REQ`, `EXP`, `N`) |
| `ep_session` | The signed-in user `{ userId, role, signedInAt }` |
| `ep_seed_version` | Version of the generated demo data |

### Seed data

On first load, `EP.storage.ensureSeeded()` generates about six months of realistic activity: 48 requests and 36 expense claims spread across the five employees, with manager decisions, history and notifications. The generator uses a seeded random number generator, so every browser gets the same data, with dates relative to today. Recent items are more likely to still be pending.

- **Reset demo data** (user menu or login page) regenerates everything.
- Bump `SEED_VERSION` in `js/storage.js` to force a re-seed for everyone after changing the generator.

---

## Design notes

- **Visual style:** an enterprise dashboard look with a dark sidebar, card layout, a 4px spacing scale, and colours, radii, shadows and motion all defined as CSS variables at the top of `styles.css`.
- **Interactivity:** hover lift on cards, animated modals and dropdowns, toast confirmations, cards that animate out of the approval queue, and a shake on invalid fields. All animation is turned off for users who set `prefers-reduced-motion`.
- **Responsive:** breakpoints at 1200 / 960 / 720 / 480px. Below 960px the sidebar becomes an off-canvas drawer. Below 720px tables reflow into labelled cards and forms become one column. Below 480px modals become bottom sheets.
- **Charts:** each request type and status keeps one colour on every chart, using a colour-blind-checked categorical palette. Charts use thin marks, a single y-axis, legends only for multi-series charts, hover tooltips (with a crosshair on line charts), and a "Show data table" under every chart.
- **Accessibility:** semantic landmarks and a skip link. Labels are tied to every control. Inline errors are linked with `aria-describedby` and fields get `aria-invalid`. The modals have a focus trap and close with Esc. The tabs follow the ARIA pattern, and status badges always pair an icon with text.

---

## Limitations

- This is a front-end demo. Anyone can "sign in" as anyone, and the data is only as private as the browser profile.
- `localStorage` holds roughly 5 MB per site. Image receipts are compressed, but many large PDFs can fill it. If that happens the app shows an error toast, and **Reset demo data** clears it.
- Data is per browser. It isn't shared between devices or browsers.
