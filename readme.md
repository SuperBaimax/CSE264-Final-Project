# RELAY DASHBOARD

CSE 264 Final Project · Fall 2026

The dashboard lets subscribers see their plan, data allowance, server list, and service announcements. Administrators can add and edit server entries. The course demo uses sample traffic and server data in PostgreSQL. React and Vite power the client, and Express and `pg` power the API.

## Team Members and Roles

| Name | Lehigh email | Role / responsibilities |
| --- | --- | --- |
| Yusong Bai | yub229@lehigh.edu| project design, backend, database |
| Steven Zhang| stz229@lehigh.edu | Frontend, test|


## Application Features

- Account registration, sign-in, and sign-out through the Express API. An HttpOnly session cookie restores sign-in after a refresh.
- Server-side role checks. Administrators can publish plans and create or edit nodes with optional IP addresses. Subscribers can choose published plans and read the server directory.
- PostgreSQL stores accounts, sessions, subscriptions, plans, daily traffic, servers, and announcements.
- The dashboard displays quota usage and provides server search, region filters, and administrator forms. The usage API returns daily traffic for 7-day and 30-day views.
- Recharts renders daily upload and download traffic. Members can choose a published demo plan and see the servers available to that plan. Administrators assign servers to all members or one plan.

## Run the Demo Locally

You need Node.js, npm, and a PostgreSQL database or course schema with permission to create tables. Open a separate terminal for the server and client. The example runs the API on port 4000 and Vite on port 5173.

### Server

In PowerShell, from the repository root:

```powershell
cd  \server
npm run dev
```

Set the following in `server/.env` using your assigned database connection details. The server uses TLS for PostgreSQL.

| Variable | Purpose |
| --- | --- |
| `POSTGRES_HOST` | Database hostname |
| `POSTGRES_PORT` | Database port, usually `5432` |
| `POSTGRES_DBNAME` | Database name |
| `POSTGRES_USERNAME` | Database account with access to your project schema |
| `POSTGRES_PASSWORD` | Database password |
| `PORT` | Set to `4000` for this walkthrough |
| `CLIENT_ORIGIN` | Allowed browser origin. Defaults to `http://localhost:5173` |

For a fresh database schema, run the setup script once, then start the server:

```powershell
node db/setup.js
npm run dev
```

Open `http://localhost:4000/up` for a quick server startup check. To use a different API port, set that port in both `PORT` and `VITE_API_URL`.

### Client

In another PowerShell terminal, from the repository root:

```powershell
cd  \client
npm run dev
$env:VITE_API_URL = 'http://localhost:4000'
npm run dev
```

Open `http://localhost:5173`. Use `localhost` in both URLs so the browser sends the session cookie. To save the API URL across terminal sessions, put `VITE_API_URL=http://localhost:4000` in `client/.env`. If Vite chooses another port, set `CLIENT_ORIGIN` to the URL Vite prints and restart the API.

### Build on a new application server

Point the API's PostgreSQL settings at the new database and run `node db/setup.js` once from `server/`. The entire database definition is in `server/db/schema.sql`. Start the API with `npm start` from the same directory.

In `client/`, install dependencies with `npm ci`. Set `VITE_API_URL` to the browser-accessible API origin **before** running `npm run build`, then serve `client/dist/`. Set the API’s `CLIENT_ORIGIN` to the frontend origin. For production, serve the frontend and API over HTTPS on the same site so browsers can send the session cookie.

### Set Up the Demo Accounts

1. Use **Create account** to register two distinct demo accounts. This example uses `testClient@123.com` and `testAdmin@123.com`.
2. From the `server/` folder in a third terminal, run:

   ```powershell
   node db/seed-demo.js subscriber@example.invalid admin@example.invalid
   ```

   The first email gets a demo subscription with 14 days of sample traffic. The second account becomes an administrator. The script also adds sample plans, nodes, and an announcement. Rerunning it preserves an existing current subscription and existing node edits.

3. Sign in as the subscriber. Demo Basic has the shared nodes. Choose Demo Premium on **Plans** and switch to **Servers** to see the extra Demo New York node. Switch back to Demo Basic to hide it again. Choosing a different plan starts a new demo subscription. The daily chart keeps showing the account’s usage history.
4. Sign in as the administrator. Open **Servers**, edit a node, and change **Plan access** to one of the plans or **All members**. Reload the subscriber dashboard to confirm that its available nodes reflect the change.

Keep database credentials in the local `.env` file. The dashboard accounts have their own passwords.

## API Guide

Authentication uses the session cookie issued by `POST /api/auth/login`. Send JSON for requests with a body.

| Method | Path | Access and request | Success response |
| --- | --- | --- | --- |
| GET | `/` | Public | API welcome text |
| GET | `/up` | Public | `{ "status": "up" }` |
| POST | `/api/auth/register` | Public, name, email, password | `201` with the new user |
| POST | `/api/auth/login` | Public, email and password | Current user and session cookie |
| GET | `/api/auth/me` | Signed-in user | Current user and role |
| POST | `/api/auth/logout` | Send `{}` | `204`, clears the current session |
| GET | `/api/dashboard` | Signed-in user | User, current subscription, available servers, plans, and announcements. Administrators receive all servers and plans. |
| PUT | `/api/dashboard/subscription` | Signed-in user, JSON `planId` for a published plan | `204`, selects the plan for the current account |
| GET | `/api/dashboard/usage?days=7` | Signed-in user, `days` is `7` or `30` | Daily upload and download totals in bytes, grouped by UTC date |
| POST | `/api/admin/plans` | Administrator, `name` and positive whole numbers `quotaGb`, `durationDays`, and `devices` | `201` with the published plan |
| POST | `/api/admin/servers` | Administrator, name and region, optional status, `planId`, and `ipAddress` | `201` with the new server |
| PATCH | `/api/admin/servers/:id` | Administrator, any of name, region, status, `planId`, or `ipAddress` | Updated server |

A server `planId` of `null` makes it available to all signed-in users. A numeric `planId` restricts it to members with an active subscription to that plan. Administrators see the full server list and its IP addresses. An `ipAddress` is a plain IPv4 or IPv6 address. Send `null` to clear it. Valid server statuses are `online`, `maintenance`, and `offline`. A signed-out request to a protected route gets `401`. An ordinary user trying to write through the admin route gets `403`.


## Technical design

The React dashboard calls an Express API to load account data and submit changes.

Express uses a session cookie to identify the user and checks the user's role before allowing administrative actions. PostgreSQL stores and process the application data.

For example, when a subscriber selects the 30-day traffic view, React requests
`GET /api/dashboard/usage?days=30`. Express reads the subscriber's daily totals
from PostgreSQL and returns them as JSON. Recharts plots the upload and download
values in the browser. The course demo uses seeded traffic records.


## AI Use

Codex assisted with repository analysis (Translation, work split, timeline designe), portions of the backend(mostly analysis other current dashboard code and how to use the api to communicate between proxy server and dashboard server) and frontend implementation(how to use Rechart), local validation(deploy and test a local database on my own computer and teach me how to control it), and this documentation. 

Although this is not AI but I still think I need to include this, it is an opensource dashboard used by other commercial VPN websites. I get some of the inspiration and code ideas from it:

```
https://github.com/Nice-Derrick/DK_Theme
```

And this is the proxy protocol I used for my proxy server:

```
https://github.com/enfein/mieru
```

---

## Assignment

You will work in teams of 3 (one team of 4) to build a fully functional web application that brings together what we've covered this semester and pushes into something new.

### Milestones

Dates for the milestones are posted on CourseSite.

| Milestone | What |
| --- | --- |
| Groups | Team name and members, emailed to the instructor |
| Project Idea | High-level overview of the app: what it does and what data sources it may use |
| Project Document | Name, team roles, how you meet each requirement, user story / use case, technical design (stack + architecture diagram) |
| Project Check-In | In class: show that users can log in and that the app stores and retrieves data through your internal API |
| In-Class Presentation & Demo | 10-minute presentation and live demo during the last week of classes; every member presents |
| Final Submission | Code and README in this repo |
| Technical Presentation | 30-minute code walkthrough during the final exam period; sign up on CourseSite; every member presents |

### Project Requirements
Your web application must include:
* **User Accounts & Roles:** At least two user roles (e.g., user/admin, free/paid). At least one action in the app must be available to only one of the roles.
* **Database:** Store and retrieve data from a database of your choice.
* **Interactive UI:** Forms, real-time updates, animations, or other dynamic elements.
* **New Library or Framework:** At least one library or framework not covered in class. React, Express, Next.js and TypeScript are covered in class, so they don't count. Examples that would count: a charting library (Chart.js, Recharts), real-time updates (Socket.IO), a database library (Prisma).
* **Internal REST API:** An API layer used to store and retrieve data.

Optional: an external REST API (e.g., Reddit, Spotify, OpenWeather). It isn't required for full credit.

### Final Deliverables
1. **Codebase (this GitHub repo):** well-structured, clean code; meaningful commits and use of branches; **no API keys, passwords or other secrets committed**. Keep them in a `.env` file (already listed in `.gitignore`).
2. **README.md:** the "Your Project" section above, fully filled in.
3. **In-Class Presentation & Demo** (10 minutes).
4. **Technical Presentation & Demo** (30 minutes).

### Grading (100 points)
Individual grades may be adjusted based on peer evaluations.

**In-Class Presentation and Demo (33 points)**
| Category | Points | Description |
| --- | --- | --- |
| Project Purpose and Value | 10 | Clear explanation of what the app does, who its users are, and the value it gives them |
| Feature Showcase and Demo | 10 | Engaging walkthrough of key features with a live, working demo |
| Roadmap and Presentation | 10 | Future features or polish mentioned; organized, confident, time-aware delivery |
| Peer Communication | 3 | Communicates effectively to a non-technical audience and answers peer questions |

**Technical Presentation (33 points)**
| Category | Points | Description |
| --- | --- | --- |
| Architecture and Stack Explanation | 10 | Explains system design, technologies used, and reasoning behind choices |
| Key Feature Implementation | 10 | Shows core functionality, logic, routing, data flow, and how challenges were solved |
| Code Quality and Code Organization | 8 | Clean, modular, readable code with consistent naming, plus good Git practice (meaningful commits and branches) |
| Depth of Understanding | 5 | Strong grasp of how the app works; handles technical questions |

**Project Delivery (34 points)**
| Category | Points | Description |
| --- | --- | --- |
| Project Functionality | 15 | Meets all required features and functionality; app runs correctly |
| UI/UX Interactivity | 9 | Responsive, intuitive, and accessible interface with thoughtful interaction design |
| Use of New Tool/Technology | 5 | Successfully integrates one tool/library/framework not taught in class |
| Documentation | 5 | Clear README with setup instructions, tech stack, API guide, and screenshots |
