# V-Analyse

A tool to set academic targets for the remaining part of a VIT semester based on actual class data.  

## Prerequisites

Ensure the following are installed:

- **Node.js 20 or later**
- **npm**
- **MongoDB Community Edition** (running locally or remotely)
- **Google OAuth Client ID** for Google sign-in
- **Git** (for cloning the repository)

Verify your installations:

```bash
node --version
npm --version
mongosh --version
```

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/YOUR_USERNAME/cohort-analytics-mern.git
cd cohort-analytics-mern
```

### 2. Configure MongoDB

Ensure MongoDB is running.

For a native Linux installation, you can check its service status using:

```bash
sudo systemctl status mongod
```

The application uses the following default connection string:

```text
mongodb://127.0.0.1:27017/cohort_analytics
```

You can override this using the `MONGODB_URI` environment variable in the server configuration.

### 3. Configure Google OAuth

Google sign-in requires an OAuth 2.0 Client ID.

1. Open the [Google Cloud Console](https://console.cloud.google.com/).
2. Create a project.
3. Navigate to **APIs & Services → OAuth consent screen**.
4. Configure the consent screen. Choose Internal if available; otherwise, use External.
5. Navigate to **APIs & Services → Credentials**.
6. Create an OAuth Client ID and select **Web application**.
7. Add the following authorised JavaScript origin:

   ```text
   http://localhost:5173
   ```

8. Copy the generated Client ID.

No redirect URI is required for the Google Identity Services button flow.

If using an External consent screen in testing mode, add your Google Workspace account as a test user.

The application restricts authentication to configured VIT Google Workspace domains.

### 4. Configure the backend

Navigate to the server directory:

```bash
cd server
npm install
cp .env.example .env
```

Open `server/.env` and configure the following variables:

| Variable | Description |
|---|---|
| `MONGODB_URI` | MongoDB connection string |
| `GOOGLE_CLIENT_ID` | Google OAuth Client ID |
| `SESSION_SECRET` | Secret used for signing sessions |
| `ALLOWED_EMAIL_DOMAINS` | Permitted Google Workspace domains |
| `ADMIN_EMAILS` | Comma-separated administrator email addresses |
| `CLIENT_ORIGINS` | Frontend origins allowed to make state-changing requests |
| `MIN_PEERS` | Minimum cohort size for displaying aggregate statistics |

Example configuration:

```env
MONGODB_URI=mongodb://127.0.0.1:27017/cohort_analytics

GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com

SESSION_SECRET=your-generated-secret

ALLOWED_EMAIL_DOMAINS=vitstudent.ac.in

ADMIN_EMAILS=your_email@vitstudent.ac.in

CLIENT_ORIGINS=http://localhost:5173

MIN_PEERS=10
```

Generate a secure session secret:

```bash
openssl rand -base64 48
```

Replace `SESSION_SECRET` with the generated value.

Add your VIT email address to `ADMIN_EMAILS` to obtain administrator privileges and access cohort creation functionality.

Multiple administrator addresses can be separated by commas.

Install dependencies and start the development server:

```bash
npm run dev
```

The backend API will be available at:

```text
http://localhost:4000
```

### 5. Configure the frontend

Open a second terminal from the project root:

```bash
cd client
npm install
cp .env.example .env
```

Configure `client/.env`:

```env
VITE_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
```

Use the same Google OAuth Client ID configured in the backend.

Start the frontend:

```bash
npm run dev
```

The application will be available at:

```text
http://localhost:5173
```

The Vite development server automatically proxies `/api` requests to the Express backend running on port 4000.

### 6. Sign in

Open [http://localhost:5173](http://localhost:5173) in your browser.

Sign in using your VIT Google Workspace account.

- Students can search for cohorts by course code, slot or faculty.
- Administrators can create and manage cohorts.
- Users can enter their assessment marks and explore their standing, grade targets and grade predictions.

## Demo Dataset

A synthetic dataset is provided to help explore the application without requiring an existing class.

From the server directory:

```bash
npm run seed
```

This creates a demonstration cohort:

| Property | Value |
|---|---|
| Course code | `DEMO101` |
| Students | 40 synthetic students |
| Faculty | Demo Faculty |
| Grading mode | Relative |

The synthetic accounts use `@seed.invalid` email addresses and cannot authenticate.

To explore the dataset:

1. Sign in using your VIT account.
2. Search for `DEMO101`.
3. Open the demonstration cohort.
4. Enter your assessment marks.
5. Explore your standing, grade targets and grade predictions.

The dataset intentionally leaves the FAT and subsequent assessments empty to allow experimentation with future marks.

To remove the synthetic dataset:

```bash
npm run seed -- --clean
```

**Warning:** The seed script refuses to run when `NODE_ENV=production`. Always verify your MongoDB connection string before running it.

## Running Tests

The project contains three independently maintained packages.

### Grading Engine

```bash
cd engine
npm install
npm test
```

### Backend

```bash
cd server
npm test
npm run typecheck
```

Backend tests use an in-memory data store and do not require a running MongoDB instance.

### Frontend

```bash
cd client
npm run typecheck
npm run build
```

## Project Structure

```text
cohort-analytics-mern/
│
├── engine/                  # Grading and statistical computation engine
│   ├── src/
│   └── test/
│
├── server/                  # Express API and MongoDB integration
│   ├── src/
│   │   ├── auth/
│   │   ├── data/
│   │   ├── models/
│   │   ├── routes/
│   │   └── seed/
│   ├── scripts/
│   └── test/
│
├── client/                  # React frontend
│   └── src/
│
├── docs/                    # API, authentication and local setup documentation
│   ├── API.md
│   ├── AUTH.md
│   └── LOCAL.md
│
└── README.md
```

## Privacy and Security

- Google authentication is restricted to configured VIT Workspace domains.
- Sessions use HTTP-only cookies.
- Individual assessment marks are accessible only to their respective owners.
- Cohort comparisons expose aggregate statistics rather than other students' individual marks.
- Aggregate statistics are subject to a configurable minimum cohort-size threshold (`MIN_PEERS`).
- Environment files and credentials must never be committed to version control.

Never use real student data in public repositories, demonstration datasets or unprotected development environments.

## Additional Documentation

- [Local Development Guide](docs/LOCAL.md)
- [Authentication Architecture](docs/AUTH.md)
- [API Documentation](docs/API.md)
