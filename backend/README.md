# Backend ka complete workflow aur code guide

Ye README backend ko setup karne se lekar request handle hone aur response bhejne tak simple Hinglish mein samjhata hai.

## 1. Backend kya karta hai?

Ye Express + TypeScript backend personal finance app ke liye hai. Isme:

- User register/login aur Google login kar sakta hai.
- Income aur expense transactions manage ki ja sakti hain.
- Receipt image se transaction details nikaali ja sakti hain.
- Analytics aur AI-based financial reports milti hain.
- MongoDB mein users, transactions aur reports save hote hain.

## 2. Request ka basic safar

Jab frontend backend ko request bhejta hai, aam taur par ye steps hote hain:

1. `src/index.ts` Express server start karta hai aur middleware set karta hai.
2. URL ke hisaab se request `src/routes/` ke route tak jaati hai.
3. Login ke baad protected routes JWT token check karte hain.
4. Controller request se body, query ya ID leta hai; zaroorat par Zod validator se check karta hai.
5. Service business logic chalati hai aur MongoDB/models ya external service se baat karti hai.
6. Controller JSON response bhejta hai.
7. Beech mein error aaye to `asyncHandler` usse central `errorHandler` tak bhejta hai.

Short version:

```text
Frontend -> Express middleware -> Route -> JWT check (protected routes)
         -> Controller -> Validator -> Service -> MongoDB / external service
         -> JSON response
```

## 3. Project ko local machine par chalana

### Zaroori cheezein

- Node.js aur npm
- MongoDB connection string (local MongoDB ya hosted MongoDB)
- Neeche diye gaye features ke liye unke external service credentials

### Install aur run

Terminal mein backend folder ke andar:

```bash
npm install
```

Backend folder mein `.env` file banao (example: `backend/.env`) aur apni settings bharo. Uske baad:

```bash
npm run dev
```

Default port `8000` hai. Frontend development origin `http://localhost:5173` CORS mein allowed hai.

Production build/run scripts:

```bash
npm run build
npm start
```

`build` TypeScript ko `dist/` mein compile karta hai; `start` `dist/index.js` chalata hai.

### Environment variables

| Variable | Kaam | Default / zaroorat |
| --- | --- | --- |
| `NODE_ENV` | Environment mode | Default `development` |
| `PORT` | Server port | Default `8000` |
| `BASE_PATH` | API routes ka common prefix | Default `/api` |
| `MONGO_URI` | MongoDB connection string | Zaroori; default nahi |
| `JWT_SECRET` | Login token sign/verify karne ki secret key | Zaroori; default nahi |
| `JWT_EXPIRES_IN` | Login token expiry, jaise `15m` | Default `15m` |
| `JWT_REFRESH_SECRET` | Refresh token ke liye configured secret | Zaroori; refresh-token route abhi nahi hai |
| `JWT_REFRESH_EXPIRES_IN` | Refresh token expiry setting | Default `7d`; refresh-token route abhi nahi hai |
| `GOOGLE_CLIENT_ID` | Google ID token verify karne ke liye | Zaroori; default nahi |
| `GOOGLE_CLIENT_SECRET` | Google client secret | Zaroori; default nahi |
| `GMAIL_CLIENT_ID` | Gmail transactional email OAuth client ID (separate from Google sign-in) | Gmail integration ke liye zaroori |
| `GMAIL_CLIENT_SECRET` | Gmail transactional email OAuth client secret | Gmail integration ke liye zaroori |
| `GMAIL_REDIRECT_URI` | Google OAuth callback URL; Google Cloud mein isi exact URI ko register karein | Gmail integration ke liye zaroori |
| `GMAIL_REFRESH_TOKEN` | Gmail send scope ke liye one-time setup se mila long-lived refresh token | Gmail sending ke liye zaroori |
| `GMAIL_SETUP_SECRET` | Setup URL endpoint ko protect karne wala random secret (kam-se-kam 32 characters); request header `x-gmail-setup-secret` se bhejein | Setup ke liye zaroori |
| `GEMINI_API_KEY` | Receipt scan aur report insights ke liye Gemini | Zaroori; default nahi |
| `CLOUDINARY_CLOUD_NAME` | Receipt image upload storage | Zaroori; default nahi |
| `CLOUDINARY_API_KEY` | Cloudinary credential | Zaroori; default nahi |
| `CLOUDINARY_API_SECRET` | Cloudinary credential | Zaroori; default nahi |
| `RESEND_API_KEY` | Welcome/report emails bhejne ke liye Resend | Zaroori; default nahi |
| `RESEND_MAILER_SENDER` | Email ka sender address | Default `onboarding@resend.dev` |
| `FRONTEND_ORIGIN` | Config mein rakha frontend origin | Default `localhost`; current CORS list alag se `index.ts` mein hai |

Code startup par in settings ko load karta hai, isliye table mein "Zaroori; default nahi" likhe variables ko `.env` mein sabko set karna hoga, even agar abhi unka feature use nahi kar rahe. `get-env` `.env` ko backend root ya `src/` se load kar sakta hai. `DOTENV_CONFIG_PATH` set karke doosra path bhi diya ja sakta hai. Secrets ko Git mein commit mat karein.

## 4. Server start hote waqt kya hota hai?

`src/index.ts`:

1. Environment variables load karta hai.
2. Express JSON aur URL-encoded request body parse karne wale middleware lagata hai.
3. Passport aur CORS configure karta hai.
4. `/api` (ya `BASE_PATH`) ke neeche routes mount karta hai.
5. MongoDB se connect karta hai; connection fail ho to process band ho jaata hai.
6. `NODE_ENV=development` hone par recurring transaction cron job start karta hai.

CORS allow-list abhi code mein `http://localhost:5173` aur `https://jocular-madeleine-de937f.netlify.app` hai. Naya frontend origin use karne par `src/index.ts` ki list update karni hogi.

## 5. Login aur authentication

### Email/password register

`POST /api/auth/register`

1. `auth.validator.ts` name, email aur password validate karta hai.
2. `auth.service.ts` check karta hai ki email pehle se use to nahi hua.
3. MongoDB transaction mein user aur default monthly report setting save hote hain.
4. Password save hone se pehle bcrypt se hash hota hai.
5. Welcome email bhejne ki koshish hoti hai; email fail ho tab bhi registration successful rehta hai.

### Email/password login

`POST /api/auth/login`

1. Email/password validate hote hain.
2. User MongoDB se milta hai aur password hash verify hota hai.
3. Backend JWT banata hai aur user (password ke bina), token expiry aur report setting return karta hai.
4. Protected request mein token `Authorization: Bearer <token>` header se bhejo.

### Google login

`POST /api/auth/google` body mein `{ "id_token": "..." }` leta hai. Backend Google token verify karta hai; naya user ho to usse save karke welcome email bhejta hai; phir app ka JWT aur user details return karta hai.

> Dhyaan rahe: password login response mein token ka naam `accessToken` hai; Google login response mein `token` hai.

### Protected routes kaise check hote hain?

`passport.config.ts` Bearer JWT ko verify karta hai, `userId` se user MongoDB mein dhoondhta hai, aur request ke `req.user` mein set karta hai. Invalid token ya user na milne par protected endpoint access nahi hota.

## 6. API routes

Default prefix `/api` hai. `BASE_PATH` badalne par neeche diye gaye paths mein `/api` ki jagah woh prefix use hoga.

### Auth (public)

| Method | Path | Kaam |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Naya account |
| `POST` | `/api/auth/login` | Email/password login |
| `POST` | `/api/auth/google` | Google ID token login/signup |

### User, transactions, reports aur analytics (JWT required)

| Method | Path | Kaam |
| --- | --- | --- |
| `GET` | `/api/user/current-user` | Logged-in user ki details |
| `POST` | `/api/transaction/create` | Ek transaction banana |
| `POST` | `/api/transaction/bulk-transaction` | Ek saath transactions import karna (maximum 300) |
| `GET` | `/api/transaction/all` | Transactions list; `keyword`, `type`, `recurringStatus`, `pageSize`, `pageNumber` filters |
| `GET` | `/api/transaction/:id` | Ek transaction dekhna |
| `PUT` | `/api/transaction/update/:id` | Transaction update |
| `PUT` | `/api/transaction/duplicate/:id` | Transaction ki copy banana |
| `DELETE` | `/api/transaction/delete/:id` | Ek transaction delete |
| `DELETE` | `/api/transaction/bulk-delete` | Body mein `transactionIds` dekar multiple delete |
| `POST` | `/api/transaction/scan-receipt` | `receipt` naam ke multipart file field se image bhejkar details scan karna |
| `GET` | `/api/analytics/summary` | Income, expenses, balance aur saving stats |
| `GET` | `/api/analytics/chart` | Date ke hisaab se income/expense chart data |
| `GET` | `/api/analytics/expense-breakdown` | Expense categories ka breakdown |
| `GET` | `/api/report/generate` | Diye gaye date range ki report aur AI insights |
| `GET` | `/api/report/all` | Saved report history; `pageSize`, `pageNumber` |
| `PUT` | `/api/report/update-setting` | Automatic report on/off setting |

Analytics ke liye optional query parameters `preset`, `from`, `to` hain. Preset values: `30days`, `lastMonth`, `last3Months`, `lastYear`, `thisMonth`, `thisYear`, `allTime`. Custom range mein `from` aur `to` dono bhejein. Report generate karne ke liye `from` aur `to` date query mein bhejein.

Transaction body mein aam fields `title`, `type` (`INCOME`/`EXPENSE`), positive `amount`, `category`, `date`, aur optional `description`, `paymentMethod`, `isRecurring`, `recurringInterval` hain. Bulk create ke liye body `{ "transactions": [...] }`; bulk delete ke liye `{ "transactionIds": ["..."] }` format hai.

## 7. Transactions ka workflow

- `transaction.validator.ts` transaction ki fields aur types check karta hai.
- Service har transaction ko logged-in `userId` ke saath save karti hai.
- Amount MongoDB mein paise (amount × 100) ke roop mein store hota hai; response/analytics mein rupee unit mein convert hota hai.
- List endpoint keyword, type, recurring status aur pagination support karta hai.
- Read/update/delete/duplicate operations user ID ke saath record dhoondhte hain, isliye doosre user ke transaction ko ID se access nahi karna chahiye.
- Recurring transaction banate waqt `nextRecurringDate` calculate hoti hai.

### Receipt scan

1. Request mein `receipt` image upload hoti hai.
2. Multer/Cloudinary image ko store karta hai (limit 2 MB; supported format JPG/PNG).
3. Backend uploaded image Gemini ko bhejta hai.
4. Gemini se title, amount, date, category, payment method jaise fields nikaale jaate hain.
5. Ye endpoint transaction save nahi karta; extracted details frontend ko deta hai, jise user baad mein transaction ke roop mein save kar sakta hai.

## 8. Analytics aur reports

Analytics services MongoDB aggregation se selected date range ka data nikaalti hain:

- Summary: income, expenses, balance, saving percentage aur pichhle period se change.
- Chart: har date ka income/expense.
- Expense breakdown: top 3 categories aur baaki ko `others` mein group karke percentage.

Manual report endpoint date range ki income/expense aur top expense categories nikaalta hai, phir Gemini se insights banwata hai. Is request se report email ya report history record automatic nahi banta.

## 9. Background jobs aur email

### Recurring transactions

`src/cron/scheduler.ts` roz UTC `00:05` par due recurring transactions process karta hai. Har due item ke liye MongoDB transaction mein:

1. Original transaction ki ek non-recurring copy banti hai.
2. Original recurring transaction ki agli date aur `lastProcessed` update hote hain.

Ye scheduler filhaal sirf `NODE_ENV=development` mein start hota hai.

### Monthly report job ki current state

`src/cron/jobs/report.job.ts` enabled report settings ke liye pichhle mahine ki report generate karke email bhej sakta hai aur report history update karta hai. Lekin ye job abhi `src/cron/scheduler.ts` mein register nahi hai. Isliye server start hone par automatic monthly report job nahi chalti.

Welcome aur report emails shared `sendEmail()` mailer se bheje jaate hain. Full Gmail OAuth configuration ho to Gmail primary provider hai; Gmail configuration na ho to configured Resend use hota hai. Welcome email failure account creation ko nahi rokta.

### Gmail API transactional email setup

`sendEmail()` shared interface ko use karta hai. Sabhi Gmail OAuth credentials aur refresh token configured hon to Gmail API (`gmail.send`) primary provider hota hai. Generic Gmail delivery failure par Resend configured ho to fallback hota hai; missing, invalid, expired, ya revoked refresh token par fallback nahi hota aur clear failure return hoti hai. Gmail OAuth configuration absent ho to configured Resend use hota hai.

Backend folder se official Google API client install karein:

```bash
npm install googleapis
```

1. Google Cloud Console mein Gmail API enable karein aur alag OAuth 2.0 Web application client banayein. Google sign-in ke `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` ko reuse ya modify na karein.
2. Authorized redirect URI mein `GMAIL_REDIRECT_URI` ka exact value add karein; local default `http://localhost:8000/api/email/google/callback` hai.
3. Backend environment mein `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REDIRECT_URI` aur ek strong random `GMAIL_SETUP_SECRET` set karein. Setup URL request ko setup secret header se protect kiya jata hai:

   ```bash
   curl -H "x-gmail-setup-secret: YOUR_GMAIL_SETUP_SECRET" \
     http://localhost:8000/api/email/google/auth
   ```

4. JSON mein returned `authorizationUrl` ko browser mein kholein, Gmail access dein, aur callback ke one-time response se refresh token ko `GMAIL_REFRESH_TOKEN` environment variable mein copy karein. Refresh token ko logs, source control, ya public chat mein na bhejein. Setup state 10 minute mein expire hoti hai aur callback par ek baar hi use hoti hai.
5. Backend ko restart karein. Gmail API access token ko refresh token ke zariye automatically refresh karta hai. Agar refresh token revoke/expire ho, setup dobara chalayein aur environment variable update karein.

Google OAuth consent screen ko **Testing** mode mein rakhne par external test users ke refresh tokens aam taur par 7 din baad expire hote hain (jab app sirf basic identity scopes na maang raha ho). Is integration ka Gmail send scope is limitation mein aata hai. Long-running production email ke liye consent screen ko production mein publish karein. Gmail scope verification ke adheen hai; Google ki current OAuth verification requirements, app/domain verification, privacy policy aur zaroorat par security assessment poori karein. Verification requirements aur timelines Google ki policy ke mutabiq badal sakti hain.

### Local Windows daily runner

The registered scheduler's only active job processes due recurring transactions daily at **00:05 UTC**. The report job is not registered, so the local runner does not generate reports or send emails.

Run once manually from the backend folder:

```powershell
npm.cmd run daily-run
```

The runner sets its own process timezone to UTC, connects to the configured MongoDB database, reuses `processRecurringTransactions`, then disconnects. The runner and development scheduler share one stable MongoDB lock in `daily_job_runs`; its fencing token identifies each owner, and `lastCompletedRunDate` tracks the latest completed UTC date. An active lease prevents overlap across midnight, while an expired lease can be reclaimed after a crashed process. Each occurrence checks and renews lock ownership inside its MongoDB transaction, and only advances the recurring source if its expected next date still matches. Creating the occurrence and advancing its source remain atomic. Failed runs can retry up to three times; a partial failure is recorded as failed so a later run can retry still-due transactions, while successfully advanced recurring transactions are not picked up again.

For a safe command/configuration check that does not connect to MongoDB or execute jobs:

```powershell
npm.cmd run daily-run -- --dry-run
```

#### Automate with Windows Task Scheduler

1. Open **Task Scheduler** and choose **Create Task**.
2. Under **Triggers**, create a daily trigger at the local wall-clock time corresponding to **00:05 UTC**. For a Windows machine set to India Standard Time (UTC+05:30), use **05:35**. Adjust for the machine's time zone and daylight-saving changes, if applicable.
3. Under **Actions**, choose **Start a program**:
   - **Program/script:** `C:\Windows\System32\cmd.exe`
   - **Arguments:** `/d /c ""C:\Program Files\nodejs\npm.cmd" run daily-run"`
   - **Start in:** the absolute backend directory, for example `C:\Users\admin\Desktop\Finance-ai\backend`
4. Choose **Do not start a new instance** if the task is already running. The database lock also protects against duplicate runner processes.
5. Run the task once manually from Task Scheduler and review its **History** and **Last Run Result**. The runner's started/completed/failed messages appear in the task's process output when output capture is configured.

The runner never starts Express or calls `initializeCrons`, so normal Render/API startup remains separate. It uses the same MongoDB URI as the backend; keep the local environment file private and do not put credentials in the Task Scheduler arguments.

## 10. Error handling

- Zod validation error par `400` ke saath field/message details aati hain.
- Multer upload error par `400` response milta hai.
- App ke known errors (jaise not found/unauthorized) apne status code aur error code ke saath aate hain.
- Unexpected error par `500 Internal Server Error` response milta hai.
- `asyncHandler` async controller ke errors central error middleware tak forward karta hai.

## 11. Code folders ka matlab

| Folder | Kaam |
| --- | --- |
| `src/config/` | Environment, MongoDB, JWT/Passport, Gemini, Cloudinary aur email configuration |
| `src/routes/` | URL ko controller se jodna |
| `src/controllers/` | Request padhna aur HTTP response dena |
| `src/validators/` | Zod se request data validate karna |
| `src/services/` | Business logic aur database/external service calls |
| `src/models/` | Mongoose schemas: users, transactions, reports, report settings |
| `src/middlewares/` | Async error forwarding aur central error response |
| `src/cron/` | Scheduled jobs aur recurring transactions/reports ka processing |
| `src/mailers/` | Welcome/report email aur templates |
| `src/utils/` | Password hashing, dates, currency, JWT aur AI prompts |
| `src/enums/` | Shared allowed values jaise date ranges aur error codes |

Extra files:

- `src/@types/index.d.ts`: Express `req.user` ko project ke `UserDocument` type se extend karta hai.
- `src/@types/report.type.ts`: report email data ka TypeScript shape.
- `src/mailers/templates/report.template.ts`: monthly report email ka HTML layout.
- `src/cron/jobs/report.job.ts`: report generate/email/history ka job code; scheduler mein abhi wired nahi.
- `src/cron/jobs/transactions.job.ts`: recurring transaction processor.

### Controller responsibilities

- `auth.controller.ts`: register/login body validate karta, service call karta aur status/JSON response bhejta hai.
- `googleAuthController.ts`: Google ID token validate karke user create/login karta. Ye asyncHandler ke bajay apna `try/catch` use karta; missing/invalid token par `400`, caught auth error par `500` deta hai.
- `user.controller.ts`: authenticated `req.user._id` se current user fetch karta.
- `transaction.controller.ts`: request body, route ID, query filters/pagination ya uploaded file leta; matching transaction service call karta.
- `analytics.controller.ts`: `preset`, `from`, `to` query values ko service arguments mein badalta hai.
- `report.controller.ts`: report pagination, report setting body, ya from/to date query handle karta.

User profile update route code mein commented out hai; current user read endpoint hi active hai.

### Response ke actual field names

| Endpoint | Response detail |
| --- | --- |
| `POST /api/auth/login` | `user`, `accessToken`, `expiresAt`, `reportSetting` |
| `POST /api/auth/google` | `user`, `token`, `expiresAt` |
| `POST /api/transaction/create` | `transaction` |
| `GET /api/transaction/all` | List property ka naam `transations` hai (code mein spelling aisi hi hai), saath mein `pagination` |
| `POST /api/transaction/bulk-transaction` | `insertedCount`, `success` |
| `DELETE /api/transaction/bulk-delete` | `deletedCount` aur `sucess` (response field ki spelling code mein aisi hi hai) |
| `POST /api/transaction/scan-receipt` | `data` mein extracted details |

Update/delete endpoints success message return karte hain; updated/deleted document body mein nahi aata. Controllers response message ko alag `message` field mein bhejte hain.

Receipt service ke kuch failures (jaise Gemini/JSON processing error ya required field missing) error object ke roop mein return hote hain, lekin service unhe throw nahi karti. Isliye controller un cases mein bhi HTTP `200` bhej sakta hai; response ke `data.error` ko client ko check karna chahiye.

## 12. Chhoti par zaroori baatein

- `GET /` abhi health-check endpoint nahi hai; `src/index.ts` mein test `BadRequestException` throw hota hai.
- Refresh-token secrets config mein hain, lekin refresh-token API flow maujood nahi hai.
- CORS allow-list `FRONTEND_ORIGIN` se automatically nahi banti; origins `src/index.ts` mein set hain.
- Server start hote hi MongoDB connection establish karne ki koshish hoti hai. `MONGO_URI` sahi aur database reachable hona chahiye.

---

# Code ke andar detail mein

Upar quick overview tha. Is section mein har important layer ka kaam aur data ek request se agle step tak kaise jaata hai, detail mein diya hai.

## 13. Kaunsa code kis layer mein hai?

Har feature aam taur par is chain ko follow karta hai:

```text
routes/<feature>.route.ts
    -> controllers/<feature>.controller.ts
        -> validators/<feature>.validator.ts
        -> services/<feature>.service.ts
            -> models/<feature>.model.ts
            -> external service (agar feature use karta hai)
```

| Feature | Route | Controller | Validator | Service | Database model / integration |
| --- | --- | --- | --- | --- | --- |
| Auth | `routes/auth.route.ts` | `controllers/auth.controller.ts`, `controllers/googleAuthController.ts` | `validators/auth.validator.ts` | `services/auth.service.ts` | `User`, `ReportSetting`, Google OAuth, Resend |
| User | `routes/user.route.ts` | `controllers/user.controller.ts` | - | `services/user.service.ts` | `User` |
| Transactions | `routes/transaction.route.ts` | `controllers/transaction.controller.ts` | `validators/transaction.validator.ts` | `services/transaction.service.ts` | `Transaction`, Cloudinary, Gemini |
| Analytics | `routes/analytics.route.ts` | `controllers/analytics.controller.ts` | Query values seedhe controller se liye jaate hain | `services/analytics.service.ts` | `Transaction` |
| Reports | `routes/report.route.ts` | `controllers/report.controller.ts` | `validators/report.validator.ts` | `services/report.service.ts` | `Transaction`, `Report`, `ReportSetting`, Gemini, Resend |

Controller ko HTTP ki details sambhalni chahiye: request se input lena aur response/status code bhejna. Service mein feature ka kaam hota hai. Model MongoDB document ka format tay karta hai.

## 14. MongoDB models: database mein kya save hota hai?

### `User` - `models/user.model.ts`

| Field | Matlab |
| --- | --- |
| `name` | User ka naam; required aur trim hota hai |
| `email` | Required, unique, trim aur lowercase hota hai |
| `password` | Local account ke liye required; save se pehle bcrypt hash hota hai |
| `provider` | `local` ya `google`; default `local` |
| `profilePicture` | Optional URL; default `null` |
| `createdAt`, `updatedAt` | Mongoose timestamps |

Model ke do important methods:

- `comparePassword(password)`: plaintext input ko stored hash se compare karta hai. Google user ka password nahi hota, isliye result `false` hota hai.
- `omitPassword()`: response bhejne ke liye object se password field hata deta hai.

### `Transaction` - `models/transaction.model.ts`

| Field | Matlab |
| --- | --- |
| `userId` | Owner ka `User` reference |
| `title`, `category`, `type`, `amount` | Transaction ki main details |
| `type` | `INCOME` ya `EXPENSE` |
| `amount` | Positive number. Save hote waqt rupees se paise mein convert hota hai |
| `date` | Transaction ki date; default current time |
| `description`, `receiptUrl` | Optional text aur receipt URL |
| `paymentMethod` | `CARD`, `BANK_TRANSFER`, `MOBILE_PAYMENT`, `AUTO_DEBIT`, `CASH`, `OTHER`; default `CASH` |
| `isRecurring` | Kya ye recurring rule hai; default `false` |
| `recurringInterval` | `DAILY`, `WEEKLY`, `MONTHLY`, `YEARLY` ya `null` |
| `nextRecurringDate` | Agli copy kab banani hai |
| `lastProcessed` | Recurring rule aakhri baar kab process hua |
| `status` | `PENDING`, `COMPLETED`, `FAILED`; default `COMPLETED` |
| `createdAt`, `updatedAt` | Mongoose timestamps |

Schema ka `amount` setter `amount * 100` karke integer paise store karta hai. Getter use wapas rupees mein deta hai. MongoDB aggregation ke andar getter nahi chalta, isliye analytics/report aggregation ke raw paise ko service khud divide karke rupees banati hai. `formatCurrency()` INR/Indian number formatting use karta hai.

### `ReportSetting` - `models/report-setting.model.ts`

Ek user ki automatic report preferences:

- `userId`: `User` reference.
- `frequency`: abhi sirf `MONTHLY` allowed.
- `isEnabled`: automatic reports on/off.
- `nextReportDate`, `lastSentDate`: report schedule track karne ke liye.
- `createdAt`, `updatedAt`: timestamps.

### `Report` - `models/report.model.ts`

Generated/sent report ka history record:

- `userId`: report ka owner.
- `period`: jaise `November 1 - 30, 2026`.
- `sentDate`: processing/send attempt ka waqt.
- `status`: `SENT`, `PENDING`, `FAILED`, ya `NO_ACTIVITY`.
- `createdAt`, `updatedAt`: timestamps.

Dhyaan rahe: manual `GET /report/generate` report calculate karke response deta hai, par `Report` history document nahi banata. History write karne wala code report cron job mein hai; woh filhaal scheduler se connect nahi hai.

## 15. Service-by-service: andar kya hota hai?

### `auth.service.ts`

**`registerService(body)`**

1. MongoDB session aur transaction shuru karta hai.
2. Same email wala user dhoondhta hai; milne par registration reject hota hai.
3. User save karta hai. `User` model password hash karta hai.
4. Usi database transaction mein default enabled monthly `ReportSetting` bhi save karta hai.
5. Database transaction successful hone ke baad welcome email bhejne ki koshish hoti hai.
6. User ka password-free object return hota hai.

Email bhejne mein problem aaye to signup rollback nahi hota.

**`loginService(body)`**

1. Email se user dhoondhta hai.
2. Password hash compare karta hai.
3. `userId` claim ke saath signed JWT banata hai; configured expiry ke hisaab se `expiresAt` bhi deta hai.
4. Report setting ka chhota view read karta hai.
5. Password-free user, token, expiry aur setting return karta hai.

### `user.service.ts`

**`findByIdUserService(userId)`** user ko ID se read karta hai aur password hata kar return karta hai. Current-user endpoint aur JWT verification dono isi service ko call karte hain.

### `transaction.service.ts`

| Service function | Kya karta hai |
| --- | --- |
| `createTransactionService` | Input ke saath owner `userId` save karta hai; recurring ho to agla due date nikalta hai |
| `getAllTransactionService` | User ke records list karta hai; title/category keyword, type aur recurring filter, page/size apply karta hai |
| `getTransactionByIdService` | ID **aur owner ID** se record dhoondhta hai; na mile to not-found error |
| `duplicateTransactionService` | Owner ka record copy karta hai, title/description mein duplicate label lagata hai; nayi copy recurring nahi hoti |
| `updateTransactionService` | Owner ka record dhoondhkar supplied fields set karta hai; recurring date dobara calculate karta hai |
| `deleteTransactionService` | Owner ke record ko delete karta hai; na mile to not-found error |
| `bulkDeleteTransactionService` | Sirf current user ke diye IDs delete karta hai; deleted count zero ho to not-found error |
| `bulkTransactionService` | Validated list ko MongoDB `bulkWrite` se insert karta hai; imported records recurring nahi hote |
| `scanReceiptService` | Uploaded image URL se bytes padhta hai, Gemini ko bhejta hai, parsed transaction details return karta hai |

List filter details:

- `keyword`: title ya category mein case-insensitive partial match.
- `type`: `INCOME` ya `EXPENSE`.
- `recurringStatus`: `RECURRING` ya `NON_RECURRING`.
- `pageSize` default `20`; `pageNumber` default `1`; sort latest-created first.

Create/update mein recurring interval ke liye daily/weekly/monthly/yearly values hain. `calculateNextOccurrence()` date-fns ke through agla interval nikalta hai. Agar create ki date se nikla agla due date pehle hi beet chuka ho, service aaj se agla interval calculate karti hai.

### `analytics.service.ts`

Teeno analytics MongoDB aggregation pipeline se nikalte hain. Har pipeline logged-in `userId` se data isolate karta hai.

**`summaryAnalyticsService(userId, preset, customFrom, customTo)`**

- `getDateRange()` se date period decide hota hai.
- Current period ke `INCOME` aur `EXPENSE` alag sum hote hain.
- `availableBalance = income - expenses`.
- `saving percentage = (income - expenses) / income * 100`; income zero ya kam ho to `0`.
- `expense ratio = expenses / income * 100`; income zero ya kam ho to `0`.
- All-time ko chhodkar previous comparable period ke totals aur percentage changes bhi nikalne ki koshish hoti hai.
- Amount values paise se rupees mein convert hokar response mein jaate hain.

**`chartAnalyticsService(...)`**

- Transactions ko `YYYY-MM-DD` ke hisaab se group karta hai.
- Har din ka income, expense aur counts nikalta hai.
- Date order mein chart points aur date preset return karta hai.

**`expensePieChartBreakdownService(...)`**

- Selected period ke `EXPENSE` records ko category se group karta hai.
- Highest expense wali top 3 categories deta hai.
- Baaki categories ko `others` mein jodta hai.
- Total spend ke andar har category ka percent calculate karta hai.

`getDateRange()` ka default preset `30days` hai. Custom range tabhi use hoti hai jab `from` aur `to` dono maujood hon. `last3Months` ka code pichhle 3 completed months leta hai, current month ko nahi.

### `report.service.ts`

| Function | Kaam |
| --- | --- |
| `getAllReportsService` | Current user ke report history records pagination ke saath read karta hai |
| `updateReportSettingService` | ID ya email se user dhoondhta hai; setting na ho to default monthly setting banata hai; `isEnabled` aur agla report date update karta hai |
| `generateReportService` | Date range ke transactions aggregate karke summary, top 5 expense categories, savings rate aur AI insights banata hai |

`generateReportService()` agar range mein koi income ya expense activity nahi paata to `null` return karta hai. Report ke amounts INR rupees mein output hote hain. Manual generate endpoint aur cron dono is service ko use kar sakte hain.

AI insight call fail ho, response empty ho ya JSON parse na ho to service empty insights array return karti hai; report ke numeric summary calculations alag se bante hain.

## 16. Receipt image -> Cloudinary -> Gemini: poora flow

Receipt scan endpoint ek **image upload + AI extraction** workflow hai. Ye apne aap database mein transaction create nahi karta.

```text
Frontend
  -> POST /api/transaction/scan-receipt
     multipart/form-data: receipt=<image>, Authorization: Bearer <JWT>
  -> Multer file ko validate/limit karta hai
  -> Cloudinary image store karta hai aur file.path URL deta hai
  -> scanReceiptController file ko scanReceiptService tak bhejta hai
  -> Service Cloudinary URL se image bytes download karti hai
  -> Bytes ko Base64 mein convert karke Gemini ko bhejti hai
  -> Gemini ka JSON parse hota hai
  -> Extracted fields + receiptUrl frontend ko response mein milte hain
  -> Frontend/user details review karke alag se create transaction request bhej sakta hai
```

### Upload restrictions

`config/cloudinary.config.ts` ke mutabik:

- Multipart file field ka naam `receipt` hona chahiye.
- Ek file allowed hai; limit `2 MB` hai.
- JPG/JPEG aur PNG formats configured hain.
- Cloudinary folder `images` hai.
- Upload ke baad `file.path` Cloudinary URL ke taur par use hota hai.

### Gemini ko bheja jaane wala receipt prompt

Prompt `utils/prompt.ts` mein `receiptPrompt` hai. Iska requested JSON shape:

```json
{
  "title": "Merchant/store name ya short description",
  "amount": 58.43,
  "date": "2025-05-08",
  "description": "Purchased items ka short summary",
  "category": "groceries",
  "type": "EXPENSE",
  "paymentMethod": "CARD"
}
```

Gemini ko bheja jaane wala prompt (payment-method list runtime par model ke enum se banti hai):

```text
You are a financial assistant that helps users analyze and extract transaction details from receipt image (base64 encoded)
Analyze this receipt image (base64 encoded) and extract transaction details matching this exact JSON format:
{
  "title": "string",          // Merchant/store name or brief description
  "amount": number,           // Total amount (positive number)
  "date": "ISO date string",  // Transaction date in YYYY-MM-DD format
  "description": "string",    // Items purchased summary (max 50 words)
  "category": "string",       // category of the transaction
  "type": "EXPENSE"           // Always "EXPENSE" for receipts
  "paymentMethod": "string"   // One of: CARD, BANK_TRANSFER, MOBILE_PAYMENT, AUTO_DEBIT, CASH, OTHER
}

Rules:
1. Amount must be positive
2. Date must be valid and in ISO format
3. Category must match our enum values
4. If uncertain about any field, omit it
5. If not a receipt, return {}
```

Prompt ke baad code ye example bhi Gemini ko bhejta hai:

```json
{
  "title": "Walmart Groceries",
  "amount": 58.43,
  "date": "2025-05-08",
  "description": "Groceries: milk, eggs, bread",
  "category": "groceries",
  "paymentMethod": "CARD",
  "type": "EXPENSE"
}
```

Receipt image bhejne ka actual Gemini call roughly is tarah kaam karta hai:

```text
file.path -> axios GET (arraybuffer) -> Buffer -> Base64
  -> createUserContent([receiptPrompt, createPartFromBase64(base64, file.mimetype)])
  -> genAI.models.generateContent({
       model: "gemini-3.6-flash",
       config: { temperature: 0, topP: 1, responseMimeType: "application/json" }
     })
```

Prompt ke key rules:

1. Amount positive number ho.
2. Date valid ISO date ho (`YYYY-MM-DD`).
3. Receipt ka type hamesha `EXPENSE` ho.
4. `paymentMethod` model ke allowed values mein se ho.
5. Uncertain field ko omit karo.
6. Image receipt nahi hai to `{}` return karo.
7. Response JSON ho; Gemini call `responseMimeType: "application/json"` aur `temperature: 0` use karti hai.

Code response se optional Markdown JSON fences hata kar `JSON.parse()` karta hai. `amount` ya `date` missing ho to error-shaped data return hota hai; valid extraction mein default title `Receipt` lag sakta hai aur original `receiptUrl` bhi response mein aata hai.

Code-level note: prompt category ke liye enum ka zikr karta hai, lekin model mein `category` ek required string hai, fixed category enum nahi.

## 17. Report -> Gemini -> email ka flow

### Manual report request

```text
GET /api/report/generate?from=2026-11-01&to=2026-11-30
Authorization: Bearer <JWT>
```

1. `report.controller.ts` `from`/`to` ko `Date` banata hai.
2. `generateReportService()` current user ke period transactions MongoDB se aggregate karta hai.
3. Income, expenses aur top 5 expense categories calculate hote hain.
4. Savings rate calculate hoti hai: `(income - expenses) / income * 100` (income zero/kam ho to zero).
5. `reportInsightPrompt()` financial numbers aur category data ke saath Gemini ko prompt banata hai.
6. AI response JSON parse karke insights bante hain.
7. Controller report JSON return karta hai. Is route mein email send ya history save nahi hoti.

### Gemini ko report insight ke liye prompt

`utils/prompt.ts` mein `reportInsightPrompt()` financial data ko prompt mein daalta hai. Gemini se kaha jaata hai:

- Financial coach ki tarah user se seedhi, conversational language mein baat kare.
- User ke actual income, expenses, balance, saving rate aur top categories ko dekhkar advice de.
- Exactly 3 chhote practical insights de.
- Sirf JSON string array return kare; Markdown ya extra explanation nahi.

Prompt mein report period, total income, total expenses, available balance, savings rate aur category list interpolate hote hain. Is function ka main prompt template:

```text
You are a friendly and smart financial coach, not a robot.

Your job is to give exactly 3 good short insights to the user based on their data
that feel like you're talking to them directly.

Each insight should reflect the actual data and sound like something a smart money
coach would say based on the data — short, clear, and practical.

Report for: <periodLabel>
- Total Income: <totalIncome>
- Total Expenses: <totalExpenses>
- Available Balance: <availableBalance>
- Savings Rate: <savingsRate>%

Top Expense Categories:
<categoryList>

Guidelines:
- Keep each insight to one short, realistic, personalized, natural sentence.
- Use conversational language, correct wording, and avoid generic advice.
- Include specific data (like amounts and percentages) when helpful.
- Always use comma formatting for dollar amounts (for example, $1,500.00).
- Be encouraging if the user spent less than they earned.
- Focus on practical, next-step advice if the balance is negative.
- Format response exactly as ["Insight 1", "Insight 2", "Insight 3"].
- Output only a single, plain JSON array of 3 strings. No Markdown or explanation.
```

Prompt `reportInsightPrompt()` mein numbers ke saath rupee symbol bhi jodta hai, lekin ek instruction dollar formatting ka example deta hai. Category percentage prompt text banate waqt code mein `percentage * 100` hota hai. Gemini ka output model response hai; code usse JSON parse karta hai, lekin exactly 3 strings hone ki alag schema validation nahi karta.

Expected response ka example shape:

```json
[
  "Aapne is mahine income se kam kharch kiya, achha kaam!",
  "Food category aapka sabse bada expense tha.",
  "Agla step: apne balance ka ek hissa regular savings mein rakhein."
]
```

### Email send path

- `sendWelcomeEmail()` welcome email ka text/HTML banata hai.
- `sendReportEmail()` report summary aur `report.template.ts` se HTML banata hai.
- Dono `mailers/mailer.ts` ke `sendEmail()` ko call karte hain; Gmail primary hai jab poora OAuth config set ho, aur configured Resend optional fallback hai.
- Gmail sender authenticated mailbox hota hai; Resend sender address `RESEND_MAILER_SENDER` se set hota hai.
- `sendEmail()` errors log karke `{ success: false, error }` return karta hai; successful send par `{ success: true, messageId }` return hota hai.
- Registration email result inspect nahi karta, kyunki welcome email account create karne ke baad best-effort hai.
- Report job `sendReportEmail()` ke returned `success` value ko inspect nahi karta. Kyunki `sendEmail()` error ko throw karne ke bajaay `{ success: false }` return karta hai, report job is case mein bhi `emailSent = true` set kar sakta hai. Isliye history status email ke actual delivery ka hamesha proof nahi hota.

### Scheduled monthly report code ki limitation

`cron/jobs/report.job.ts` pichhle calendar month ko report range maanta hai. Enabled aur due `ReportSetting` records ke liye ye:

1. User ko setting ke `userId` se populate karta hai.
2. `generateReportService()` call karta hai.
3. Activity ho to report email bhejta hai.
4. MongoDB session/transaction mein `Report` history aur next schedule update karta hai.
5. Send call reject/throw ho to failed status record karne ki koshish karta hai; activity hi na ho to `NO_ACTIVITY` record karta hai. `sendEmail()` aam email errors ko throw nahi karta, isliye upar diya gaya returned-status caveat apply hota hai.

**Lekin current `cron/scheduler.ts` sirf `processRecurringTransactions` register karta hai. `processReportJob` cron schedule mein register nahi, isliye monthly email flow automatic nahi chalega jab tak usse scheduler mein add na kiya jaaye.**

## 18. Validators: request mein kya allowed hai?

### Auth validator

- Name trim ke baad 1-255 characters.
- Email trim + valid email; 255 characters tak.
- Password trim ke baad minimum 4 characters.

### Transaction validator

- Title aur category empty nahi ho sakte.
- Type `INCOME` ya `EXPENSE`.
- Amount positive aur kam se kam `1`.
- Date valid ISO datetime string ya JavaScript date ho sakti hai.
- `isRecurring` default `false`.
- Payment method default `CASH`.
- Bulk request mein 1-300 transactions allowed; amount par additional upper cap `1,000,000,000` hai.
- Bulk delete mein kam se kam ek ID, har ID 24 characters ki honi chahiye.
- Update validator create schema ka partial form hai: fields optional hote hain.

### Report setting validator

`PUT /api/report/update-setting` body mein `isEnabled` boolean le sakta hai. Field optional hai kyunki update schema partial hai.

Email/password registration ke waqt default monthly setting enabled banayi jaati hai. Google signup code `ReportSetting` create nahi karta; report-setting endpoint mein setting missing ho to default disabled monthly setting banayi jaati hai.

### Input ke kuch practical edge cases

- Password validator ka minimum 4 characters hai; is validator mein maximum length rule nahi hai.
- Transaction base validator ka `amount` positive aur `>= 1` hona chahiye. Bulk validator additional `<= 1,000,000,000` limit lagata hai.
- Update schema optional fields allow karta hai, lekin service kuch string fields ko sirf truthy hone par set karti hai. Isliye `description: ""` bhejna existing description clear karne ka reliable tareeqa nahi hai.
- `GET /api/report/generate` ke `from`/`to` controller mein dates mein convert hote hain, magar invalid/missing date ke liye dedicated request validator nahi hai.

## 19. Auth token ki technical details

- JWT payload mein `userId` hota hai.
- Token audience `user` aur algorithm `HS256` hai.
- Passport sirf `Authorization: Bearer <token>` se token extract karta hai.
- Token valid hone ke baad DB se user dobara fetch hota hai, fir `req.user` set hota hai.
- Iska matlab user delete/invalid ho jaaye to purana token akela user ko protected data access nahi dilata.
- Refresh token ke secrets/expiry config mein hain, lekin refresh-token issue ya refresh endpoint ka code nahi hai.

Frontend request ka chhota example:

```http
Authorization: Bearer eyJ...
Content-Type: application/json
```

## 20. Config, middleware aur shared helpers

| File/group | Backend mein role |
| --- | --- |
| `config/env.config.ts` + `utils/get-env.ts.ts` | Environment variables read karta hai; missing required variable par startup/import error deta hai |
| `config/database.config.ts` | Mongoose connection; connection fail ho to process exit |
| `config/passport.config.ts` | JWT Bearer strategy aur user lookup |
| `config/cloudinary.config.ts` | Cloudinary upload storage aur Multer limits |
| `config/google-ai.config.ts` | Gemini client; model name `gemini-3.6-flash` |
| `config/resend.config.ts`, `mailers/mailer.ts` | Resend clients/configuration aur email send call |
| `config/http.config.ts` | HTTP status code constants |
| `middlewares/asyncHandler.middlerware.ts` | Async controller exception ko `next(error)` ke zariye bhejta hai |
| `middlewares/errorHandler.middleware.ts` | Zod, Multer, `AppError` aur generic errors ka JSON response banata hai |
| `utils/app-error.ts` | `BadRequestException`, `UnauthorizedException`, `NotFoundException` jaise errors |
| `utils/bcrypt.ts` | Bcrypt hashing aur password comparison |
| `utils/jwt.ts` | Access JWT sign karta hai aur expiry timestamp nikaalta hai |
| `utils/date.ts` | Analytics ke preset/custom date ranges banata hai |
| `utils/helper.ts` | Recurring date, agla monthly report date aur capitalization |
| `utils/format-currency.ts` | Rupees/paise conversion aur INR formatting |
| `enums/data-range.enum.ts` | Analytics range ke allowed preset values |
| `enums/error-code.enum.ts` | API errors ke string error codes |

`errorHandler.middleware.ts` Zod error ko `400` + field/message list, Multer error ko `400`, `AppError` ko uske status code, aur baaki errors ko generic `500` mein badalta hai. Async handlers se aane wale errors is central middleware tak pahunchte hain.

## 21. Routes ke request/response ka practical example

### Transaction create

Request:

```http
POST /api/transaction/create
Authorization: Bearer <JWT>
Content-Type: application/json
```

```json
{
  "title": "Salary",
  "type": "INCOME",
  "amount": 50000,
  "category": "Salary",
  "date": "2026-12-01T10:00:00.000Z",
  "description": "Monthly salary",
  "isRecurring": false,
  "paymentMethod": "BANK_TRANSFER"
}
```

Controller validation ke baad service `req.user` se owner ID leti hai aur transaction save karti hai. Success par `201` aur transaction object milta hai.

### Receipt scan

```bash
curl -X POST http://localhost:8000/api/transaction/scan-receipt \
  -H "Authorization: Bearer <JWT>" \
  -F "receipt=@receipt.jpg"
```

Response extracted fields deta hai; iske baad frontend un fields ko edit/confirm karke `/api/transaction/create` call kar sakta hai.

### Analytics filters

```text
GET /api/analytics/summary?preset=lastMonth
GET /api/analytics/chart?preset=30days
GET /api/analytics/expense-breakdown?from=2026-11-01&to=2026-11-30
```

Har response logged-in user ke data par based hota hai. `preset` na bhejne par date utility ka default last 30 days hai.

## 22. Code mein maujood operational caveats

Ye points documentation mein isliye hain taaki current behavior aur intended behavior mix na hon:

1. **Recurring job environment:** recurring transactions ka job code `NODE_ENV=development` par hi startup se schedule hota hai; production mode mein `initializeCrons()` call nahi hota.
2. **Monthly report job:** job implementation available hai, par scheduler mein register nahi hai.
3. **Manual report input:** controller `from`/`to` ko `Date` mein convert karta hai, par in query values par Zod validation nahi chalata.
4. **CORS:** origin allow-list `src/index.ts` mein fixed hai; `FRONTEND_ORIGIN` variable se list update nahi hoti.
5. **Root `/`:** current implementation test `BadRequestException` throw karti hai, isliye ise health endpoint ke roop mein use na karein.
6. **Google auth response:** Google controller `token` return karta hai, normal login `accessToken`.
7. **Receipt scan:** image upload aur Gemini extraction ke baad transaction save karna alag API call hai.
8. **Report email status:** mailer error ko return value mein deta hai, lekin report cron us return value ka `success` field check nahi karta.
9. **MongoDB transactions:** signup aur recurring/report processing Mongoose transactions use karte hain. Local MongoDB setup ko transactions support karna chahiye (jaise replica set); standalone MongoDB configuration mein transaction fail ho sakti hai.
9. **MongoDB transactions:** signup aur recurring/report processing Mongoose transactions use karte hain. Local MongoDB setup ko transactions support karna chahiye (jaise replica set); standalone MongoDB configuration mein transaction fail ho sakti hai.
